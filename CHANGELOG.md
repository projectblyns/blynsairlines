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


## v0.4.3.3 — Aircraft/Seat Map Linking, Flight ID & Local FIDS Visibility

**Tarikh:** 17 Disember 2026

### Isu asal
- Simpan Aircraft gagal apabila Seat Map yang dipilih tidak dijumpai walaupun Seat Map boleh dipautkan kepada Aircraft dari arah sebaliknya.
- Pautan Aircraft ↔ Seat Map kelihatan tidak konsisten.
- Airport Admin memaparkan Airline Status sebagai `unknown` kerana Flight dan Flight Operation boleh menggunakan kunci dokumen yang berbeza.
- Airport Admin memerlukan pilihan local status `cancelled` dan kawalan untuk menyembunyikan atau memaparkan operasi pada FIDS.

### Perubahan
- Tetapkan ID dokumen mengikut primary ID setiap modul: `aircraftId`, `seatMapId`, `flightId`, `packageId`, `airportId`, `terminalId`, `gateId`, `counterId`, `beltId`, `operationId` dan `staffId`.
- Betulkan punca utama: `seatMaps` tidak lagi disimpan menggunakan `aircraftId` sebagai document ID; `flights` tidak lagi disimpan menggunakan `aircraftId` sebagai document ID.
- Seat Map dan Aircraft kini menyimpan rujukan dua hala yang sepadan: `seatMaps.aircraftId` ↔ `aircraft.seatMapId`.
- Flight dan Flight Operations kini menggunakan `flightId` yang sama; Airport Admin juga boleh membaca pautan data lama berdasarkan `aircraftId` sebagai fallback.
- Apabila rekod lama Seat Map atau Flight disimpan semula, kod akan memindahkannya ke document ID yang betul dan mengemas kini pautan operasi berkaitan.
- Tambah local status `cancelled` dalam Airport Admin. Status ini mengubah paparan FIDS kepada CANCELLED tanpa mengubah `flights.status` milik Airline.
- Tambah medan boolean `showOnFids` dalam dokumen sedia ada `flightOperations`; default ialah `true`, dan nilai `false` menyembunyikan operasi daripada Main/Departure/Arrival FIDS.
- Kekalkan Firestore collection names, konfigurasi Firebase, PIN, Rules, dan sambungan terus Firebase Web SDK. Tiada collection atau service baharu.

### Skop kekal
Hanya pembaikan hubungan data Aircraft/Seat Map/Flight/Flight Operations serta pilihan local cancellation dan FIDS visibility. Tiada modul atau portal baharu.

### Status ujian
- JavaScript syntax: passed.
- HTML parsing: passed.
- CSS structural check: passed (tiada CSS berubah).
- Firestore mock-flow: passed — canonical document keys, reciprocal Seat Map/Aircraft link, legacy Seat Map migration, legacy Flight/Flight Operation migration, local cancellation and FIDS visibility.
- Firebase live and deployed browser verification: pending user test.


# Phase 3 Passenger Website v0.1.0 — 17 December 2026

## Added
- Root Passenger Website homepage and responsive Soft Modern UI.
- Live Firestore flight search using existing Phase 2 airport, flight, aircraft, seat map, fare package and departure operation records.
- Six-step booking flow: package, seat, extras, passenger details, review and simulated payment.
- Automatic complimentary seat assignment and manually selected seats with configured seat fees.
- Eight-minute Firestore seat holds with transactional availability re-check before booking completion.
- Group booking with one PNR and a unique Ticket Number / QR for each passenger.
- In-browser PDF booking receipt and individual e-ticket/itinerary documents.
- PNR + lead surname booking retrieval, passenger ticket display, departure operation status, cancellation/refund request and document version refresh after a flight schedule/route/aircraft change.
- Firestore Rules v0.5.0 preserving Phase 2 collections and enabling Phase 3 collections; Phase 4–7 collections remain denied.
- Windows local preview launcher and Phase 3 documentation.

## Preserved
- Existing Airline Admin, Airport Admin and shared Admin/Firebase modules.
- Existing Pre-Phase FIDS HTML/CSS baseline; FIDS v0.4.3.4 integration JS is retained.
- Existing Firebase project, configuration and direct SDK architecture.

## Verification
- Static syntax, HTML/CSS structure and ZIP integrity checks performed.
- Firebase live, Rules publish, Cloudflare deployment and user/end-to-end tests are not verified by this build.
