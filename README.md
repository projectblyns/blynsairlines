# Blyns Airlines — Passenger Website Phase 3 v0.1.0

**Tarikh binaan:** 17 Disember 2026  
**Skop:** Phase 3 — Passenger Website  
**Identiti:** Private flight simulation for a small trusted community; not a real airline or public travel service.

## Apa yang dibina

- Homepage penumpang moden dan responsive dengan carian penerbangan one-way mengikut origin, destination, tarikh dan bilangan penumpang.
- Flight results mengambil data terus daripada Firestore: flight dan local departure operation ditapis mengikut airport asal; data aircraft, seat map dan fare package dipadankan daripada rekod Phase 2 sedia ada.
- Booking flow: fare package → seat selection → meal/add-ons → passenger details → review → simulated payment.
- Free Automatic Seating dan Self Seating. Caj tempat duduk dibaca daripada `seatMaps.seatDefinitions[].seatFee`.
- Seat hold lapan minit disimpan menggunakan `seatHolds`; pemilihan seat diperiksa semula dalam Firestore transaction semasa checkout.
- Group booking sehingga sembilan penumpang dalam satu PNR; setiap penumpang mendapat Passenger ID, Ticket Number dan QR individu yang unik.
- `bookings/{PNR}` menggunakan PNR sebagai Firestore document ID; `bookingId` ialah ID berasingan (`BK` + PNR). Passenger ID dan Ticket Number pula mempunyai suffix sequence bagi menjamin keunikan dalam booking tersebut.
- Booking confirmation, receipt PDF dan e-ticket/itinerary PDF. Dokumen dijana dalam browser; tiada storage/backend tambahan.
- Manage Booking menggunakan PNR + surname penumpang utama; paparkan flight status dan maklumat operasi departure yang tersedia.
- Jika flight number, route, aircraft atau jadual berubah, metadata dokumen aktif ditandakan `superseded` dan versi baharu dicipta apabila booking dibuka semula.
- Permohonan pembatalan/refund simulasi melalui PNR; tiada refund wang sebenar.
- Pautan kepada Pre-Phase FIDS; halaman Admin Phase 2 kekal sebagai halaman berasingan dan tidak dipaparkan dalam navigasi penumpang.

## Apa yang tidak dibina dalam Phase 3

Staff Portal, kiosk, QR checkpoint validation, online/staff check-in operations, baggage registration/tracking/claim, FIDS penuh Phase 4, peta terminal, GPS pesawat, payment gateway, passenger account/login dan pengesahan identiti sebenar kekal di luar skop halaman penumpang ini.

## Struktur projek

```text
/
├── index.html                         # Passenger Website (root page)
├── airline-admin.html                 # Existing Phase 2 portal — retained
├── airport-admin.html                 # Existing Phase 2 portal — retained
├── fids.html                          # Existing Pre-Phase FIDS — retained
├── fids-departures.html               # Existing Pre-Phase FIDS — retained
├── fids-arrivals.html                 # Existing Pre-Phase FIDS — retained
├── firestore.rules                    # Combined Rules v0.5.0
├── START-LOCAL.bat                    # Local HTTP preview on Windows
└── assets/
    ├── css/
    │   ├── admin.css                  # Existing Admin stylesheet
    │   ├── fids.css                   # Existing FIDS stylesheet
    │   └── passenger.css              # Phase 3 styles
    └── js/
        ├── firebase-config.js         # Owner-supplied official config
        ├── firebase.js                # Existing direct SDK initialization
        ├── admin-app.js               # Existing Admin logic
        ├── fids.js                    # Existing FIDS v0.4.3.4 integration fix
        └── passenger-app.js           # Phase 3 booking application
```

## Teknologi dan sambungan

- HTML, CSS dan JavaScript biasa.
- Cloudflare Pages static hosting; satu GitHub repository dan satu deployment.
- Firebase Web SDK modular 13.5.1 daripada browser terus ke Cloud Firestore.
- Firebase project ID mesti kekal `blynsairsystem`.
- Tiada Firebase Authentication, Worker, Pages Function, Cloud Function, API proxy, server perantara, service account atau database kedua.
- QR code dan PDF menggunakan QRCode.js serta jsPDF melalui CDN. Browser memerlukan internet untuk memuatkan library ini; jika PDF library tidak tersedia, gunakan Print / Save as PDF.

## Persediaan sebelum ujian

1. Pastikan data Phase 2 telah wujud di Firestore: sekurang-kurangnya dua airport aktif, aircraft aktif, seat map yang dipautkan kepada aircraft, satu atau lebih fare packages, dan flight yang mempunyai `farePackageIds`.
2. Pastikan flight menggunakan pasangan `originAirportId` dan `destinationAirportId` yang sah serta tarikh departure akan datang.
3. Untuk ujian Passenger Website, terbitkan `firestore.rules` versi v0.5.0 secara manual di Firebase Console. Panduan ringkas berada dalam `DEPLOY-FIRESTORE-RULES.txt`.
4. Jangan terbitkan hanya Rules lama v0.4.2 selepas ini, kerana Rules tersebut menafikan koleksi Phase 3.
5. Jangan ubah konfigurasi Firebase dalam `assets/js/firebase-config.js`; ia ialah konfigurasi rasmi yang diwarisi daripada projek.

## Preview tempatan

Pada Windows, jalankan `START-LOCAL.bat`. Ia membuka website melalui HTTP di `http://127.0.0.1:8000/`.

Atau jalankan secara manual dari root folder:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Kemudian buka `http://127.0.0.1:8000/`. Jangan buka `index.html` terus sebagai `file://`; ES modules dan Firebase SDK memerlukan HTTP/HTTPS origin.

## Deploy Cloudflare Pages

1. Extract kandungan ZIP ke root repository `blynsairlines` yang sama.
2. Pastikan fail sedia ada Admin dan FIDS tidak dipadam atau diganti dengan versi lama.
3. Commit dan push ke branch yang disambungkan kepada Cloudflare Pages.
4. Kekalkan build command kosong dan output directory `.` (repository root).
5. Selepas deployment berjaya, buka root domain untuk Passenger Website. Halaman Admin/FIDS kekal pada URL masing-masing.
6. Penerbitan fail `firestore.rules` ke GitHub tidak menerbitkan Rules ke Firebase. Rules mesti disalin dan diterbitkan melalui Firebase Console.

## Firestore collections yang digunakan

**Phase 2 (dikekalkan):** `airports`, `terminals`, `gates`, `counters`, `baggageBelts`, `aircraft`, `seatMaps`, `flights`, `flightOperations`, `faresPackages`, `staff`, serta `adminAccess/shared`.

**Phase 3:** `bookings`, `passengers`, `seatHolds`, `ticketsDocuments`, `cancellationsRefunds`.

Tiada koleksi baharu dicipta. Carian dan lookup menggunakan field tunggal supaya tidak memerlukan composite index tambahan. `bookings` menggunakan PNR sebagai document ID; `bookingId` kekal sebagai medan ID berasingan. `ticketsDocuments.referenceMetadata.flightSnapshot` menyimpan snapshot ringkas yang diperlukan untuk versi dokumen apabila flight berubah.

## Data dan keselamatan — baca sebelum deploy

Blyns Airlines kekal simulasi persendirian. Tiada Firebase Auth atau backend dibenarkan dalam blueprint. Dengan Rules direct-client tanpa Auth, Firestore **tidak boleh mengenal pasti penumpang sebenar atau mengehadkan pembaca kepada UI website**. Rules v0.5.0 membolehkan read/create/update pada lima koleksi Phase 3; query koleksi juga dibenarkan untuk lookup. Maka pengguna teknikal yang boleh mencapai projek Firebase boleh membaca atau mengubah data tersebut. PNR + surname ialah aliran lookup UI, bukan kawalan keselamatan database.

Gunakan nama, email, telefon dan butiran penumpang rekaan sahaja. Jangan masukkan maklumat peribadi sebenar, nombor pengenalan, passport, kad bank, kata laluan atau data sulit. Pembayaran hanyalah rekod MYR simulasi; tiada payment gateway atau wang ditolak.

## Status ujian dan had pengesahan

- Passenger JavaScript syntax: diperiksa secara statik.
- HTML/CSS structural checks: diperiksa secara statik.
- ZIP integrity: diperiksa selepas pakej dibina.
- Firebase live CRUD, Rules publish, Cloudflare deployment dan ujian pengguna: **belum disahkan** dari persekitaran binaan ini.
- Phase 2 juga kekal berstatus menunggu pengesahan live pengguna seperti dinyatakan dalam Blueprint v1.5; pembinaan Phase 3 tidak menaik taraf status Phase 2 secara automatik.

## Rujukan

Master Blueprint v1.5 bertarikh 17 Disember 2026 ialah dokumen rujukan induk. Identiti Soft Modern / Pastel Blue / White / Lavender, aliran booking, model data dan batas teknologi dikekalkan. Sejarah Phase 2 dan FIDS dikekalkan dalam fail changelog serta dokumen legacy.
