# CHANGELOG — Blyns Airlines

## v0.4.3 — Multi-record Admin, Live Status Sync & Pre-Phase FIDS

**Tarikh:** 17 Disember 2026

### Isu asal
- Pengguna melaporkan penciptaan rekod di Airline dan Airport terasa terhad kepada satu/terhad.
- Flight status yang dikawal Airline tidak diselaraskan dengan jelas pada Airport Admin.
- Pengguna meminta Pre-Phase FIDS ringkas yang terus menunjukkan maklumat penting Arrival + Departure.

### Perubahan
- Buang had query aplikasi 250 rekod dan semua Firestore `limit()` pada senarai Phase 2.
- Tambah `Create & add another` untuk memasukkan banyak rekod secara berterusan tanpa menutup modal.
- Semak ID terus di Firestore sebelum create bagi mengelakkan dokumen sedia ada tertindih oleh cache.
- Scope ID Gate, Counter dan Baggage Belt mengikut Airport + Terminal + kod supaya kod sama boleh wujud pada terminal berlainan.
- Kekalkan Firestore schema dan `flightOperations` asal; tiada collection atau medan tambahan diperkenalkan.
- Airport Admin membaca `flights.status` terus melalui `flightId` dengan listener Firestore live; `flightOperations.status` kekal status tempatan.
- FIDS membandingkan live snapshots dengan baseline `localStorage` untuk mengesan perubahan flight, gate, status tempatan, masa, counter dan baggage belt.
- Tambah local status `gate-change` sebagai nilai pilihan dalam medan status tempatan sedia ada.
- Tambah `fids.html` read-only, dark modern design, unified arrivals/departures, live Firebase snapshots, scrolling ticker dan highlight 12 jam.
- Tiada koleksi Firestore baharu, tiada service perantara, tiada perubahan kepada PIN/admin access atau Firebase Rules.

### Pre-Phase exception
Pre-Phase FIDS ialah paparan ringkas yang diminta pengguna, bukan penggantian Phase 4. FIDS penuh, display configurations dan pengurusan skrin kekal di Phase 4.

### Status ujian
- JavaScript syntax: passed.
- HTML parse: passed.
- CSS structural check: passed.
- Static audit for unbounded listing: passed.
- Static audit for schema preservation: passed.
- Firebase Emulator/live Firebase and browser deployment: not run; requires the user's Firebase project and deployment environment.
