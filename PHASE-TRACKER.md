# PHASE TRACKER — Blyns Airlines

## Roadmap rasmi (dikekalkan)
1. Foundation
2. Airline & Airport Management
3. Passenger Website
4. Airport LCD / FIDS
5. Staff Portal
6. Self-Service Kiosk
7. Integration & Testing

## Fokus semasa: Phase 2 sahaja

### Airline Admin
- [x] Overview
- [x] Aircraft / fleet records
- [x] Seat map configuration linked to aircraft model and capacity
- [x] Flight ID / Flight Number
- [x] Origin / destination route fields
- [x] Schedule and aircraft assignment
- [x] Fares / packages, meals, baggage allowance and insurance
- [x] Flight edit / status change / cancellation status
- [x] Automatic origin departure and destination arrival flightOperations

### Airport Admin
- [x] Airport registry and active-airport context
- [x] Terminals
- [x] Gates
- [x] Counters
- [x] Baggage belts
- [x] Local flight operation assignments and local status / estimated times
- [x] Airport staff records

### Direct Firebase / blueprint compliance
- [x] Official Firebase v1.2 config
- [x] Firebase Web SDK direct browser connection
- [x] No Firebase Authentication
- [x] No Worker / Pages Function / Cloud Function / proxy / server / service account
- [x] Firestore collection names retained
- [x] No new `routes` collection
- [x] Airport-specific queries; flight details read by linked document ID
- [x] No later-phase modules included

### Validation / release
- [x] JavaScript syntax validation (`admin-app.js`, `firebase.js`, `firebase-config.js`)
- [x] HTML parsing (`airline-admin.html`, `airport-admin.html`)
- [x] CSS parsing (`admin.css`)
- [x] Mock-browser boot dan render semua halaman Phase 2 (Airline 5 halaman, Airport 8 halaman) menggunakan Firestore stub kosong
- [x] Mock Firestore data-flow: aircraft-seatMap reciprocal link, auto departure/arrival operations, schedule update preserving manual local estimates, route change rebinds arrival operation, referenced-aircraft delete guard, salted PBKDF2-SHA256 staff PIN verifier
- [x] Static scan Direct Firebase / no Auth / no intermediary service
- [x] Static review schema dan reference checks dalam Firestore Rules
- [ ] Firestore Rules Emulator validation (belum dijalankan)
- [ ] Firebase live reads and writes (belum diuji)
- [ ] Cloudflare Pages deployment (belum dibuat)
- [ ] Owner acceptance (belum diterima)

## Status
**Phase 2 Admin package v0.3 dibina; pemeriksaan statik, mock-browser render dan mock data-flow lulus. Belum diuji dengan Firestore Rules Emulator, Firebase sebenar atau dideploy.** Phase 2 kekal berjalan sehingga Rules diuji/dipublish, bacaan dan penulisan Firebase live diuji, dan pemilik menerima hasilnya.
