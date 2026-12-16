# CHANGELOG — Blyns Airlines Admin

## v0.4 — 17 Disember 2026

**Asas revisi:** Master Blueprint v1.3. Fokus Phase 2 sahaja: Airline Admin dan Airport Admin untuk sistem tertutup komuniti kecil.

### Perubahan
- Menambah satu shared PIN page pada kedua-dua portal.
- PIN dibaca terus daripada Firestore `adminAccess/shared` melalui Firebase Web SDK.
- Tiada Firebase Authentication atau servis perantara.
- Sesi dikekalkan melalui `localStorage` pada origin yang sama; logout memadam sesi dan menyegerakkan logout ke tab lain.
- Menambah butang Log out pada kedua-dua portal.
- Mengaktifkan tindakan delete bagi Flight dan Airport Flight Operations.
- Delete untuk flight membersihkan operasi berkaitan; delete aircraft membersihkan seat map, flights dan operations yang bergantung padanya; delete airport/terminal/resource membersihkan rekod turunan mengikut pemilikan.
- Firestore Rules membenarkan `get` pada `adminAccess/shared` sahaja; perubahan PIN dibuat oleh pemilik melalui Firebase Console.
- README, Phase Tracker dan panduan setup dikemas kini.

### Kekal
- Firebase project dan konfigurasi rasmi `blynsairsystem`.
- Direct Firebase Web SDK.
- No Auth, no Worker/Pages Function/Cloud Function/API proxy/server perantara.
- Firestore schema blueprint dikekalkan; hanya satu dokumen konfigurasi `adminAccess/shared` ditambah atas permintaan pemilik.
- Airline/Airport data authority kekal berasingan.
- Tiada Passenger Website, FIDS, Staff Portal, Kiosk, printing atau modul fasa lain.

### Pengesahan
- Sintaks JavaScript: lulus `node --check`.
- Kedua-dua dokumen HTML: lulus parsing.
- Ujian UI browser menggunakan Firestore mock: PIN page kedua-dua portal, PIN salah/betul, navigasi halaman Phase 2 dan logout lulus tanpa ralat runtime.
- Semakan statik terhadap tindakan create/edit/delete dan cleanup berkaitan dibuat; operasi CRUD belum diuji terhadap Firestore sebenar.
- Firestore Emulator / Firebase live / Cloudflare deploy: belum dilaksanakan.

## v0.3
- Dua portal Admin dengan CRUD Phase 2, Direct Firebase SDK dan Firestore Rules.
- Tiada login page.
- Tidak diluluskan selepas arahan baharu menambah satu shared Admin PIN.

## v0.2
- Menggunakan Cloudflare Pages Function perantara; bercanggah dengan Blueprint v1.2 dan tidak diluluskan untuk deployment.
