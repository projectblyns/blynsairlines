# BLYNS AIRLINES — MASTER PROJECT BLUEPRINT v1.3

**Tarikh pindaan:** 17 Disember 2026  
**Rujukan induk:** Blueprint v1.2 (17 halaman asal kekal). Dokumen ini menambah addendum rasmi; semua keputusan v1.2 kekal kecuali perkara yang diubah secara jelas di bawah.

## L. Konteks projek — komuniti kecil

Blyns Airlines ialah sistem simulasi persendirian untuk kegunaan sendiri dan komuniti kecil yang dipercayai. Ia bukan portal awam, produk komersial atau perkhidmatan penerbangan sebenar. Gunakan data rekaan sahaja. Jangan membina fungsi berasaskan andaian sistem ini perlu dibuka kepada orang luar.

## M. Admin access — shared PIN

Arahan terdahulu bahawa portal dibuka tanpa login digantikan oleh satu halaman PIN ringkas. Firebase Authentication kekal tidak digunakan.

- Satu PIN sama membuka Airline Admin dan Airport Admin.
- PIN ditetapkan oleh pemilik dalam Firestore `adminAccess/shared` dengan field `pin` bertipe String.
- Kedua-dua portal membaca dokumen itu secara terus melalui Firebase Web SDK.
- PIN betul menyimpan marker sesi dalam `localStorage`.
- Sesi kekal selepas reload/menutup browser pada browser profile dan origin yang sama sehingga pengguna logout.
- Kedua-dua portal berkongsi sesi pada origin yang sama. Logout memadam sesi; tab lain pada origin sama turut kembali ke login.
- Firestore Rules membenarkan `get` hanya pada dokumen `adminAccess/shared`; portal tidak mengubah PIN.

PIN ialah UI gate untuk komuniti kecil yang dipercayai, bukan Firebase Authentication atau identiti Firestore. Kekalkan data simulasi, jangan masukkan maklumat sulit/sebenar.

## N. Kuasa CRUD Phase 2

- Airline Admin: create/read/edit/delete pada `aircraft`, `seatMaps`, `flights`, `faresPackages` dan rekod berkaitan dalam domain airline.
- Airport Admin: create/read/edit/delete pada `airports`, `terminals`, `gates`, `counters`, `baggageBelts`, `staff`, `flightOperations` dan rekod berkaitan dalam domain airport.
- Flight delete membersihkan flightOperations terjana. Aircraft delete membersihkan seat map, flights dan operations yang bergantung kepadanya.
- Terminal/resource delete membersihkan assignment tempatan yang merujuk kepada resource tersebut.
- Airport delete membersihkan facilities, operations dan staff milik airport, tetapi tidak dibenarkan selagi airport masih digunakan oleh flight milik Airline Admin; flight perlu dipadam/diubah melalui Airline Admin dahulu.
- Pemilikan data asal kekal: Airline tidak mengurus gate/counter/belt; Airport tidak mengubah aircraft, route, schedule, fares, packages atau seat configuration.

## O. Firestore tambahan yang dibenarkan

Satu collection tambahan sahaja atas permintaan pengguna: `adminAccess`, dengan document `shared` dan field `pin` (String). Tiada koleksi lain ditambah. Semua koleksi dan struktur Firestore asal blueprint kekal.

## P. Teknologi dan skop yang tidak berubah

- HTML/CSS/JavaScript biasa.
- Firebase Web SDK terus daripada browser ke Cloud Firestore projek `blynsairsystem`.
- Cloudflare Pages ialah static hosting sahaja; satu GitHub repository/deployment.
- Tiada Firebase Authentication, Worker, Pages Function, Cloud Function, API proxy, server perantara, service account atau database kedua.
- Fasa rasmi kekal: 1 Foundation; 2 Airline & Airport Management; 3 Passenger Website; 4 Airport LCD/FIDS; 5 Staff Portal; 6 Self-Service Kiosk; 7 Integration & Testing.
- Fokus semasa Phase 2 hanya Airline Admin dan Airport Admin. Jangan mula FIDS, Passenger Website, Staff Portal, Kiosk atau printing awal.

## Peraturan kesinambungan

Perubahan v1.3 ini mengatasi percanggahan berkaitan no-login Admin dalam v1.1. Semua arahan direct Firebase/no Auth serta semua skop dan pemilikan data lain dalam v1.2 terus berkuat kuasa. Setiap revisi kod perlu ada changelog, phase tracker dan status ujian yang membezakan mock, live Firebase dan deployment sebenar.
