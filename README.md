# Blyns Airlines — Phase 2 Admin + Pre-Phase FIDS v0.4.3

**Skop:** Airline Admin, Airport Admin dan satu paparan Pre-Phase FIDS ringkas sahaja.

Blyns Airlines ialah simulasi persendirian untuk kegunaan sendiri dan komuniti kecil yang dipercayai. Gunakan data rekaan sahaja.

## Fail utama

- `airline-admin.html` — Airline Admin.
- `airport-admin.html` — Airport Admin.
- `fids.html` — Pre-Phase Flight Information Display. Lalai memaparkan semua airport; gunakan `fids.html?airport=BIA` untuk fokus satu airport.

## Perubahan v0.4.3

- Buang had senarai 250 rekod; Admin memuatkan semua rekod yang sepadan tanpa had ciptaan aplikasi.
- Tambah butang **Create & add another** untuk menghasilkan banyak aircraft, seat map, flight, package, airport, terminal, gate, counter, belt dan staff secara berturutan.
- Semakan ID baharu dibuat terus kepada Firestore supaya rekod baharu tidak tertindih oleh cache lama.
- Kod Gate, Counter dan Baggage Belt kini dijadikan ID unik mengikut Airport + Terminal + kod, jadi kod sama boleh digunakan pada terminal berlainan.
- Airport Admin menyambung `flights.status` terus melalui `flightId` dan menerima live update daripada koleksi `flights`.
- `flightOperations.status` kekal status operasi tempatan Airport; status Airline dipaparkan secara berasingan tanpa menulis salinan tambahan ke Firestore.
- Tambah pilihan local status `gate-change`.
- Tambah `fids.html`: paparan gelap moden, Arrival + Departure setiap airport, flight number, route, scheduled/estimated time, gate, terminal, check-in counter, baggage belt, Airline status dan Airport local status.
- FIDS menggunakan Firestore `onSnapshot` terus dan ticker automatik. Ia mengesan perubahan status/jadual/laluan/pesawat Airline serta gate/status/masa/counter/belt Airport melalui perbandingan snapshots dengan baseline browser.
- Highlight disimpan sementara dalam `localStorage` pada peranti FIDS selama 12 jam; tiada change-log atau medan tambahan ditulis ke Firestore.
- Tiada collection baharu, tiada `displayConfigs`, tiada Worker, Function, API proxy atau backend.

## Sambungan Firebase

- Projek: `blynsairsystem`.
- Konfigurasi rasmi berada dalam `assets/js/firebase-config.js`.
- HTML/CSS/JavaScript biasa.
- Firebase Web SDK modular terus dari browser ke Firestore.
- Firebase Authentication tidak digunakan.
- Firestore Rules Phase 2 v0.4.2 masih digunakan; tiada collection tambahan diperkenalkan.

## Firestore — koleksi digunakan

Koleksi sedia ada sahaja: `airports`, `terminals`, `gates`, `counters`, `baggageBelts`, `aircraft`, `seatMaps`, `flights`, `flightOperations`, `faresPackages`, `staff`, dan dokumen PIN `adminAccess/shared`.

Struktur dan medan dokumen Firestore dikekalkan mengikut blueprint. Perubahan ini tidak menambah collection atau medan tambahan kepada dokumen flight/operation. Tiada had rekod buatan aplikasi. Operasi bulk delete/update yang menggunakan Firestore batch dipecahkan mengikut had teknikal batch.

## Penyelarasan status

- `flights.status` ialah status utama milik Airline.
- Airport Admin membaca `flights.status` terus melalui `flightId` menggunakan live snapshot.
- `flightOperations.status` ialah status operasi tempatan milik Airport.
- Kedua-dua status dipaparkan berasingan. FIDS turut memaparkan status gabungan: `cancelled` Airline paling utama; `delayed` jika Airline atau Airport menetapkan delay; status tempatan seperti check-in/boarding/arrived dipaparkan apabila Airline masih scheduled.
- Jadual rasmi dibaca daripada `flights`; estimated time, gate, counter, belt dan local status kekal daripada `flightOperations`.

## Pre-Phase FIDS

Ini ialah paparan ringkas read-only yang diminta lebih awal daripada Phase 4. Ia bukan modul konfigurasi FIDS penuh.

- Lalai: semua airport digabungkan, setiap airport mempunyai board Departure dan Arrival.
- Opsyen URL `?airport=KOD` untuk satu airport.
- Ticker automatik memaparkan Scheduled, Delayed, Cancelled, Boarding dan Gate Change mengikut data.
- Apabila FIDS telah membina baseline browser, perubahan penting dipaparkan sebagai highlight selama 12 jam. Pada paparan pertama yang belum mempunyai baseline, ia mula merekod keadaan semasa dan akan highlight perubahan selepas itu.
- Tiada `displayConfigs`, pengurusan skrin, tema per skrin, rotation control atau FIDS multi-layout Phase 4.

## Cara uji

1. Terbitkan Rules v0.4.2 di Firebase Console (jika belum).
2. Buka `airline-admin.html` dan log masuk menggunakan PIN yang disimpan di `adminAccess/shared`.
3. Cipta beberapa aircraft, seat map, packages dan flights; gunakan **Create & add another** untuk terus memasukkan rekod.
4. Buka `airport-admin.html`; cipta banyak airport, terminal, gate, counter dan baggage belt dengan kod unik. Pilih airport aktif yang betul sebelum mencipta facilities.
5. Pada Airport Admin → Flight Operations, ubah gate, local status dan estimated time.
6. Buka `fids.html` (atau `fids.html?airport=BIA`) pada peranti paparan dan biarkan halaman terus terbuka.
7. Kembali ke Airline Admin, ubah status flight kepada delayed/cancelled atau ubah jadual. Airport Admin dan FIDS menerima status Airline melalui bacaan terus daripada `flights`.
8. Ubah gate di Airport Admin; FIDS yang sedang terbuka perlu memaparkan Gate Change highlight dan gate terkini.

## Status ujian

- JavaScript syntax: passed for Admin and FIDS modules.
- HTML parsing: passed for all three entry pages.
- CSS structural check: passed.
- Static audit for unbounded listing: passed; no application `MAX_ROWS` or Firestore `limit()` remains.
- Static audit for schema preservation: passed; no new Firestore collection or metadata fields are written.
- Firebase Emulator/live Firebase and browser deployment: not run; requires the user's Firebase project and deployment environment.

## Nota komuniti kecil

PIN Admin ialah UI gate sahaja. Oleh sebab Auth/backend tidak digunakan dan Phase 2 Rules membenarkan CRUD terus, kekalkan penggunaan dalaman dan data simulasi.
