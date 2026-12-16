# CHANGELOG — Blyns Airlines Admin

## v0.3 — 16 December 2026

### Sebab revisi
Pakej v0.2 menggunakan Cloudflare Pages Function, service account, shared admin PIN dan Firestore REST proxy. Semua itu bercanggah dengan arahan wajib Direct Firebase dalam Master Blueprint v1.2.

### Fail berubah
- `airline-admin.html` — entry point statik untuk Airline Admin; memuatkan modul kongsi.
- `airport-admin.html` — entry point statik untuk Airport Admin; memuatkan modul kongsi.
- `assets/css/admin.css` — gunakan system font stack tanpa provider font luar.
- `assets/js/firebase-config.js` — konfigurasi rasmi v1.2.
- `assets/js/firebase.js` — initialize Firebase app dan Firestore terus dalam browser.
- `assets/js/admin-app.js` — buang login PIN, token session, fetch API, demo local-storage dan panggilan server; semua CRUD terus melalui Firebase Web SDK. Pulihkan deklarasi `NAV` dan `MODULES` yang tertinggal dalam skrip revisi awal; tukar helper `apiRequest` kepada `queryCollection`; semak keunikan Flight Number ketika cipta/edit; status operasi tempatan dipisahkan daripada status penerbangan Airline; buang tindakan delete pada flight supaya cancellation dibuat melalui status.
- `firestore.rules` — tambah semakan rujukan asas menggunakan `existsAfter/getAfter` untuk terminal-airport, gate/counter/belt-terminal, aircraft-seatMap, flight-aircraft/airport dan flightOperation-flight/airport/resource.
- `firestore.rules` — benarkan bacaan dan write Phase 2 dengan validasi bentuk dokumen; koleksi fasa lain kekal denied.
- `README.md` — arahan setup tanpa perkhidmatan perantara.
- `PHASE-TRACKER.md` — status revisi terkini.

### Perubahan tingkah laku
- Portal terus terbuka melalui halaman Admin masing-masing; tiada login/Auth/PIN.
- Firestore query untuk Airport Admin ditapis oleh `airportId`; penerbangan berkaitan diambil menggunakan `flightId` individu.
- Flight create/update menggunakan batch untuk mengekalkan linked departure/arrival operations.
- Flight tidak menyediakan tindakan delete; pembatalan dibuat dengan menukar status kepada `cancelled`.
- Schedule change menyegarkan estimated local time hanya apabila nilainya masih ikut jadual asal; nilai tempatan yang telah diubah dikekalkan.
- Seat map dijana berdasarkan model dan capacity aircraft; link aircraft ↔ seatMap disegerakkan.
- Penghapusan rekod asas disekat apabila rekod tersebut masih dirujuk oleh rekod lain.
- Airport Flight Operations memaparkan status penerbangan milik Airline secara berasingan daripada local status, serta gate, counter, baggage belt dan estimated time.
- Staff PIN tidak disimpan secara plain text; browser menghasilkan PBKDF2-SHA256 verifier. Ini bukan autentikasi atau perlindungan database.
- Route kekal sebagai data origin/destination pada `flights`; tiada koleksi baru.

### Kesan pada data/portal lain
Tiada perubahan nama koleksi atau hubungan ID blueprint. Koleksi later-phase tidak ditulis. Airport Admin dan Airline Admin masih dua kuasa berasingan pada UI/logik.

### Status ujian
- [x] Syntax JavaScript (`admin-app.js`, `firebase.js`, `firebase-config.js`).
- [x] HTML parsing (`airline-admin.html`, `airport-admin.html`).
- [x] CSS parsing (`admin.css`).
- [x] Mock-browser boot dan render semua halaman Phase 2 (Airline 5 halaman, Airport 8 halaman) dengan Firestore stub kosong; ini bukan ujian CRUD/live.
- [x] Mock Firestore data-flow test: reciprocal aircraft-seatMap links, dua flightOperations bagi setiap flight, schedule update mengekalkan local estimates yang telah diubah Airport, route change memindahkan arrival operation ke destinasi baharu, referenced-aircraft delete guard dan salted PBKDF2-SHA256 staff PIN verifier. Ujian ini mengesahkan logik aplikasi menggunakan fake store, bukan Firebase sebenar.
- [x] Static scan: tiada Firebase Auth, fetch endpoint, Worker, Pages Function, Cloud Function, service account atau REST proxy.
- [x] Static review Firestore Rules untuk collection dan reference checks.
- [ ] Firestore Rules Emulator validation — belum dilakukan.
- [ ] Firebase live reads/writes — belum dilakukan.
- [ ] Cloudflare Pages deployment — belum dilakukan.
- [ ] Owner acceptance — belum diperoleh.
