# Blyns Airlines — Revision v0.4.3.3

Tarikh: 17 Disember 2026
Skop: Dua pembaikan sistem sahaja.

## 1. Aircraft ↔ Seat Map / Flight ID

Punca: fungsi simpan menggunakan urutan umum ID; `aircraftId` dipilih sebelum `seatMapId` dan `flightId`. Akibatnya Seat Map/Flight boleh tersimpan dengan document path berdasarkan Aircraft ID.

Pembetulan:
- Setiap halaman menggunakan primary ID koleksinya sendiri.
- Seat Map disimpan pada `seatMaps/{seatMapId}`.
- Flight disimpan pada `flights/{flightId}`.
- Seat Map dan Aircraft saling merujuk melalui `seatMaps.aircraftId` dan `aircraft.seatMapId`.
- Flight Operations menggunakan Flight ID yang sama.
- Pautan lama yang tersimpan di bawah Aircraft ID disokong sebagai fallback dan dimigrasikan apabila rekod lama disimpan semula.

## 2. Airport Local Cancelled + FIDS visibility

- Airport Local Status menambah `cancelled`.
- `cancelled` di Airport memaparkan CANCELLED pada FIDS tanpa mengubah Airline-owned `flights.status`.
- Airport Admin mendapat checkbox **Show this operation on FIDS**.
- Tambahan medan: `flightOperations.showOnFids` (boolean). Nilai tiada dianggap true; false menyembunyikan operasi daripada Main FIDS, Departure FIDS dan Arrival FIDS.

## Fail berubah
- `assets/js/admin-app.js`
- `assets/js/fids.js`

## Fail tidak berubah
- Firebase config / SDK
- Firestore Rules
- Koleksi Firestore
- HTML/CSS FIDS dan kedua-dua portal
- PIN login dan semua servis/hosting

Tiada Firebase live test atau Cloudflare deployment dilakukan oleh pakej ini.
