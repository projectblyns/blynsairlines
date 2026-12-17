# BLYNS AIRLINES — BLUEPRINT ADDENDUM v1.4

**Tarikh:** 17 Disember 2026  
**Mengatasi:** Tiada keputusan lama dipadam. Addendum ini merekod arahan baharu pengguna dan pengecualian Pre-Phase.

## 1. Tiada had buatan untuk bilangan rekod Admin

Airline Admin dan Airport Admin tidak boleh mempunyai had rekod buatan seperti satu Airport, satu Terminal, satu Gate atau satu Aircraft sahaja. Pengguna boleh mencipta banyak rekod mengikut keperluan. Kod/ID unik masih diperlukan supaya dokumen tidak saling menindih. Halaman Admin memuatkan semua dokumen sepadan tanpa had `MAX_ROWS` buatan aplikasi. Butang `Create & add another` membolehkan penciptaan beberapa rekod secara berturutan. ID Gate, Counter dan Baggage Belt menggunakan Airport + Terminal + kod agar kod sama boleh digunakan pada terminal berlainan.

## 2. Penyelarasan status Airline kepada Airport

- `flights.status` kekal status utama di bawah Airline Admin.
- Struktur `flightOperations` dikekalkan seperti blueprint; tiada medan status tambahan ditambah.
- Airport Admin membaca `flights.status` terus melalui `flightId` menggunakan live listener.
- `flightOperations.status` kekal status operasi tempatan milik Airport Admin.
- Airport Admin memaparkan Airline status dan local status secara berasingan. Airline tidak menindih local status.

## 3. Pre-Phase FIDS — pengecualian terhad yang diluluskan

Walaupun FIDS penuh kekal Phase 4, pengguna membenarkan satu paparan website awal yang ringkas sahaja.

- Halaman `fids.html` terus memaparkan semua airport dengan board Departure dan Arrival.
- Setiap baris menyenaraikan flight number, route, scheduled/estimated time, gate, terminal, counter/baggage belt dan status.
- Background dark/moden dan teks flight information berkontras tinggi.
- Ticker bergerak automatik memaparkan Scheduled, Delayed, Cancelled, Boarding dan Gate Change mengikut data.
- Perubahan gate/status/jadual/counter/baggage belt disorot selama 12 jam dengan membandingkan live snapshots terhadap baseline browser `localStorage`. Baseline mula dibentuk ketika FIDS pertama kali dibuka; perubahan selepas itu dikesan.
- Data dibaca terus dari koleksi Firestore Phase 2 sedia ada. Tiada collection atau medan Firestore tambahan untuk change log, tiada `displayConfigs`, tiada service perantara, tiada sistem konfigurasi/rotation skrin.
- URL boleh menapis satu airport dengan `?airport=KOD`; tanpa parameter, semua airport digabungkan.

Pre-Phase FIDS ini bukan pengganti Phase 4. FIDS penuh dan pengurusan LCD multi-screen kekal pada fasa rasmi.

## 4. Kekangan teknikal Firestore

Tiada had bilangan rekod buatan pada UI, namun Firestore sendiri mempunyai had batch write teknikal. Operasi bulk delete/update perlu diproses dalam kelompok yang dibenarkan oleh Firestore.

## 5. Status versi

Blueprint v1.4 ialah addendum kepada v1.3 dan v1.2. Konteks komuniti kecil, shared PIN, direct Firebase SDK, tiada Firebase Auth dan larangan service perantara terus berkuat kuasa.
