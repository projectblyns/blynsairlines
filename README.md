# Blyns Airlines — Admin Phase 2 v0.3

**Skop:** Phase 2 — Airline & Airport Management sahaja.

Pakej ini mengandungi dua portal berasingan yang berkongsi satu projek Firestore:

- `airline-admin.html` — Airline Admin.
- `airport-admin.html` — Airport Admin.

Blyns Airlines ialah simulasi. Pakej ini tidak memproses bayaran sebenar dan tidak mengeluarkan dokumen perjalanan sah.

## Arahan blueprint yang diikuti

- Satu Firebase project rasmi: `blynsairsystem`.
- Sambungan browser terus ke Cloud Firestore menggunakan Firebase Web SDK modular.
- Tiada Firebase Authentication, tiada login, tiada admin PIN frontend.
- Tiada Worker, Pages Function, Cloud Function, Cloud Run, API proxy, REST proxy, server perantara atau service account.
- Cloudflare Pages digunakan sebagai hosting statik sahaja; satu repository dan satu deployment.
- Koleksi Firestore dan pemilikan data dikekalkan mengikut Master Blueprint v1.2. Tiada koleksi `routes` baharu.
- Route diurus sebagai `originAirportId` dan `destinationAirportId` pada dokumen `flights`.
- Airline Admin mengurus aircraft, seat maps, routes/flights, jadual, fares dan packages.
- Airport Admin mengurus airport, terminal, gate, counter, baggage belt, flight operations tempatan dan staff records.
- Membina flight secara automatik menghasilkan satu `departure` operation di airport asal dan satu `arrival` operation di airport destinasi.
- Perubahan jadual yang dibuat Airline akan mengemas kini anggaran tempatan yang masih mengikut jadual asal; anggaran tempatan yang telah diubah oleh Airport Admin dikekalkan.
- Airport Admin hanya mengubah tugasan gate/counter/belt, estimated time dan local status. Ia tidak mengubah data penerbangan milik Airline. Jadual operasi memaparkan status penerbangan Airline secara berasingan daripada local operation status supaya perubahan/cancellation Airline jelas kepada Airport.
- Seat map dijana berdasarkan model dan kapasiti aircraft yang dipilih; seat map dipautkan dua hala kepada aircraft.
- Rekod staff diurus di Airport Admin. Staff Portal dan fungsi kerja staf kekal Phase 5.
- Passenger Website, FIDS, Staff Portal, Kiosk, printing dan modul fasa lain tidak dimasukkan.

## Susunan fail

```text
Blyns_Airlines_Admin_Phase2_v0.3/
├── airline-admin.html
├── airport-admin.html
├── firestore.rules
├── README.md
├── CHANGELOG.md
├── PHASE-TRACKER.md
└── assets/
    ├── css/admin.css
    └── js/
        ├── firebase-config.js
        ├── firebase.js
        └── admin-app.js
```

## Deploy statik melalui Cloudflare Pages

1. Letakkan kandungan folder ini di root repository GitHub yang sama dengan projek Blyns Airlines.
2. Sambungkan repository tersebut kepada Cloudflare Pages.
3. Gunakan build command kosong dan output directory `.` (repository root).
4. Pastikan deployment hanya static assets; jangan cipta folder `functions/`, Worker, Pages Function atau backend tambahan.
5. Selepas deploy, buka fail `airline-admin.html` dan `airport-admin.html` pada domain Pages yang sama.

## Cara uji secara tempatan

1. Extract folder ini.
2. Jalankan local static server dalam folder tersebut:

   ```bash
   python -m http.server 8000
   ```

3. Buka `http://localhost:8000/airline-admin.html` atau `http://localhost:8000/airport-admin.html`.
4. Portal akan cuba menyambung terus ke Firebase. Tiada skrin login.

## Persediaan Firestore

1. Buka Firebase Console projek `blynsairsystem`.
2. Pastikan Cloud Firestore telah diwujudkan.
3. Buka Firestore Database → Rules.
4. Salin kandungan `firestore.rules` dan tekan Publish.
5. Muat semula salah satu portal Admin.

Tiada langkah Firebase Authentication, tiada Cloudflare Secrets dan tiada servis tambahan diperlukan. Rules turut menyemak rujukan asas seperti terminal kepada airport, gate/counter/belt kepada terminal, aircraft kepada seat map, flight kepada aircraft dan airport, serta flight operation kepada flight dan airport.

Rules ini belum diuji menggunakan Firestore Emulator dalam pakej ini. Jalankan ujian terus terhadap projek hanya selepas menyemak semula Rules yang hendak diterbitkan.

## Had keselamatan wajib difahami

Blueprint menetapkan tiada Firebase Authentication dan tiada backend dipercayai. Oleh itu Firestore tidak dapat membuktikan bahawa browser yang menulis data benar-benar Airline Admin atau Airport Admin. Rules yang disertakan menyemak bentuk/jenis data dan koleksi yang dibenarkan, tetapi akses pada koleksi Phase 2 masih boleh dibuat oleh browser awam. Portal ini hanya untuk simulasi terkawal dengan data rekaan. Jangan simpan maklumat peribadi sebenar, rahsia atau data sensitif. PIN di antara muka bukan perlindungan Firestore. Rekod `staff` termasuk `pinVerifier` dan boleh dibaca oleh client tanpa Auth melalui Rules ini; walaupun bukan PIN asal, ia tetap tidak boleh dianggap rahsia. Gunakan nama dan PIN rekaan sahaja, jangan guna PIN sebenar atau PIN yang digunakan di tempat lain.

## Koleksi Phase 2 yang digunakan

`airports`, `terminals`, `gates`, `counters`, `baggageBelts`, `aircraft`, `seatMaps`, `flights`, `flightOperations`, `faresPackages`, `staff`.

Koleksi fasa lain tidak diwujudkan atau diubah oleh pakej ini. Tiada koleksi `routes` baharu; route merupakan pasangan origin/destination dalam `flights`.

## Modul Airline Admin

- Overview.
- Fleet & Aircraft: create/edit/delete aircraft.
- Seat Configuration: cabin layout, columns, exit rows, extra-legroom rows dan seat fee; kapasiti seat map disemak terhadap aircraft.
- Routes & Flights: Flight ID dijana automatik, Flight Number, origin/destination, aircraft assignment, schedule, status, fare/package references, perubahan dan cancellation melalui pengemaskinian flight/status.
- Fares & Packages: fare class, harga MYR simulasi, baggage allowance individu/shared, meals, insurance dan included services.

## Modul Airport Admin

- Overview dengan pemilih Active Airport.
- Airport registry dan starter airports dalaman: BIA, BCA, BRA.
- Terminals, Gates, Check-in Counters dan Baggage Belts.
- Flight Operations: local gate/counter/belt assignment, estimated departure/arrival dan local operational status.
- Airport Staff Records: Staff ID, display name, airport ID, active dan PIN verifier. PIN asal tidak disimpan; verifier PBKDF2-SHA256 dijana dalam browser. Staff Portal tidak termasuk.

## Ujian dan perkara yang belum dibuat

Pengesahan yang telah dibuat untuk v0.3:
- Sintaks JavaScript untuk `admin-app.js`, `firebase.js` dan `firebase-config.js` lulus.
- Kedua-dua HTML boleh dibaca oleh parser HTML.
- Mock-browser boot dan render semua halaman Phase 2 lulus (Airline 5 halaman, Airport 8 halaman) dengan Firestore stub kosong; ini menguji render awal setiap halaman sahaja, bukan operasi CRUD Firestore sebenar.
- Semakan statik menunjukkan tiada Firebase Auth, Worker, Pages Function, Cloud Function, API proxy, service account, fetch endpoint atau koleksi `routes`.
- Firestore Rules disemak secara statik untuk skema/rujukan asas, tetapi belum diuji menggunakan Firestore Emulator.
- Firebase live reads/writes dan deployment Cloudflare Pages belum dilakukan dari sesi ini.
