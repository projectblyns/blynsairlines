# Blyns Airlines — Admin Phase 2 v0.4

**Skop:** Phase 2 — Airline & Airport Management sahaja.

Blyns Airlines ialah sistem simulasi tertutup untuk kegunaan sendiri dan komuniti kecil yang dipercayai. Ia bukan portal awam atau perkhidmatan penerbangan sebenar.

Pakej ini mengandungi dua portal berasingan yang berkongsi satu projek Firestore:

- `airline-admin.html` — Airline Admin.
- `airport-admin.html` — Airport Admin.

## Peraturan blueprint yang wajib diikuti

- Satu Firebase project rasmi: `blynsairsystem`.
- HTML, CSS dan JavaScript biasa.
- Sambungan browser terus ke Cloud Firestore menggunakan Firebase Web SDK modular.
- Tiada Firebase Authentication.
- Tiada Worker, Pages Function, Cloud Function, Cloud Run, API proxy, REST proxy, server perantara, service account atau database lain.
- Cloudflare Pages kekal sebagai hosting statik sahaja; satu repository dan satu deployment.
- Firestore collections sedia ada dikekalkan tepat seperti Blueprint. Satu dokumen akses PIN `adminAccess/shared` ditambah kerana arahan pemilik projek untuk menggunakan satu PIN bersama.
- Airline Admin dan Airport Admin ialah dua panel berasingan dengan kuasa data masing-masing.
- Kedua-dua Admin boleh create, edit dan delete rekod penuh dalam skop portal masing-masing.
- Penerbangan baharu secara automatik menghasilkan satu `departure` operation di airport asal dan satu `arrival` operation di airport destinasi.
- Perubahan jadual Airline mengemas kini anggaran tempatan yang masih mengikuti jadual asal; anggaran yang telah diubah Airport Admin dikekalkan.
- Passenger Website, FIDS, Staff Portal, Kiosk, printing dan modul fasa lain tidak dimasukkan.

## Shared Admin PIN

Kedua-dua portal menggunakan satu PIN yang sama. Ia bukan Firebase Authentication.

### Cipta PIN dalam Firestore Console

Dalam projek Firebase `blynsairsystem`, cipta:

- Collection ID: `adminAccess`
- Document ID: `shared`
- Field: `pin`
- Type: `string`
- Value: PIN pilihan pemilik projek (4 hingga 12 digit; simpan sebagai String supaya sifar di hadapan tidak hilang)

Contoh struktur dokumen (jangan gunakan nilai contoh ini sebagai PIN sebenar):

```json
{
  "pin": "GANTI_DENGAN_PIN_PILIHAN"
}
```

Firestore Rules dalam pakej membenarkan browser membuat `get` pada dokumen tepat `adminAccess/shared`, tetapi tidak membenarkan portal mengubah PIN. Pemilik projek mengubah PIN secara manual melalui Firebase Console.

### Sesi browser

- PIN yang betul membuka portal.
- Sesi disimpan pada `localStorage`, bukan `sessionStorage`, dan kekal selepas reload atau browser ditutup.
- Kedua-dua portal berkongsi sesi apabila berada pada origin/domain Cloudflare Pages yang sama.
- Butang **Log out** memadam sesi.
- Logout pada satu tab turut menamatkan sesi portal pada tab lain pada origin yang sama.
- Memadam/menukar PIN dalam Firestore tidak menamatkan sesi browser yang sudah dibuka; pengguna perlu logout untuk memaksa input PIN semula.

Nota penggunaan: PIN ini ialah pintu masuk UI untuk komuniti kecil yang dipercayai. Oleh sebab Firebase Auth dan backend perantara tidak digunakan, sesi localStorage dan PIN frontend bukan identiti keselamatan Firestore. Gunakan data simulasi sahaja, bukan maklumat peribadi sebenar atau rahsia.

## Deploy statik melalui Cloudflare Pages

1. Letakkan kandungan folder ini di root repository GitHub yang sama dengan projek Blyns Airlines.
2. Sambungkan repository kepada Cloudflare Pages.
3. Build command kosong dan output directory `.` (repository root).
4. Pastikan deployment hanya static files. Jangan cipta folder `functions/` atau backend tambahan.
5. Buka `airline-admin.html` atau `airport-admin.html` pada domain yang sama.

## Ujian tempatan

```bash
python -m http.server 8000
```

Buka `http://localhost:8000/airline-admin.html` atau `http://localhost:8000/airport-admin.html`. Modul JavaScript memerlukan HTTP origin; jangan buka fail terus menggunakan `file://`.

## Firestore Rules

1. Firebase Console → Firestore Database → Rules.
2. Gantikan kandungan Rules dengan `firestore.rules` daripada pakej ini.
3. Tekan Publish.
4. Cipta dokumen PIN seperti di atas.
5. Buka portal, masukkan PIN dan uji create/edit/delete untuk setiap modul Phase 2.

Rules ini menyemak bentuk dokumen dan rujukan Firestore yang ditetapkan. Oleh sebab tiada Auth, ia tidak dapat mengesahkan identiti individu yang menghantar write. Akses read/write koleksi operasi Phase 2 ditetapkan untuk simulasi komuniti kecil. Dokumen PIN boleh dibaca oleh client bagi tujuan semakan, jadi jangan anggap ia rahsia daripada seseorang yang mempunyai akses teknikal kepada projek.

## Koleksi Phase 2

Koleksi blueprint yang digunakan: `airports`, `terminals`, `gates`, `counters`, `baggageBelts`, `aircraft`, `seatMaps`, `flights`, `flightOperations`, `faresPackages`, `staff`.

Tambahan yang diminta untuk Admin PIN: `adminAccess/shared` sahaja. Tiada koleksi `routes` baharu; route kekal sebagai pasangan `originAirportId` dan `destinationAirportId` dalam `flights`.

## Airline Admin

- Overview.
- Fleet & Aircraft.
- Seat Configuration berdasarkan model dan kapasiti aircraft.
- Flights & Schedules: Flight ID / Flight Number, origin, destination, aircraft assignment, schedule, fare/package link, status, flight changes dan cancellation.
- Fares & Packages: fare class, simulated MYR price, baggage allowance individu/shared, meals, insurance dan included services.
- Create, edit dan delete disediakan. Memadam flight turut memadam `flightOperations` yang dijana untuk flight itu. Memadam aircraft turut memadam seat map dan flight yang bergantung kepadanya, termasuk operations yang berkaitan.

## Airport Admin

- Overview dengan pemilih Active Airport.
- Airport Registry, Terminals, Gates, Check-in Counters, Baggage Belts.
- Flight Operations: local gate/counter/belt assignment, estimated departure/arrival dan local operation status.
- Airport Staff Records: Staff ID, display name, airport ID, active dan PIN verifier.
- Create, edit dan delete disediakan. Pemadaman terminal/resource membersihkan assignment tempatan yang merujuk kepada resource tersebut. Pemadaman airport membersihkan facilities, operations dan staff yang dimiliki airport, tetapi ditolak selagi airport masih digunakan sebagai origin/destination oleh flight milik Airline Admin.

## Status pengesahan

Ujian yang dibuat dalam sesi pembangunan v0.4:
- Semakan sintaks JavaScript.
- Semakan struktur HTML.
- Semakan statik rujukan Firebase config dan tiada Firebase Auth/Worker/API proxy.
- Ujian UI browser dengan Firestore mock: kedua-dua PIN page, PIN salah/betul, navigasi semua halaman Phase 2 dan logout; tiada ralat runtime browser dalam ujian tersebut.
- Semakan kod statik untuk tindakan create/edit/delete dan pembersihan rekod berkaitan. Operasi CRUD belum dijalankan terhadap Firestore sebenar.
- Rules disemak secara statik; Firestore Emulator/live Firebase/Cloudflare deploy masih belum diuji dari sesi ini.

Jangan anggap mock test sebagai pengesahan Firebase live. Phase 2 hanya selesai selepas ujian sebenar dan penerimaan pemilik projek.
