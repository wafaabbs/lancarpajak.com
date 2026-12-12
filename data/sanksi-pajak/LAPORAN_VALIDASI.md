# Laporan Validasi — Master Database Sanksi Perpajakan

Dibangun: 2026-12-12 oleh `scripts/build_database.py`. Status keseluruhan: **LULUS**.

## Pemeriksaan

| No | Pemeriksaan | Hasil | Temuan |
|---|---|---|---|
| 1 | Tidak ada kode duplikat | LULUS | 0 |
| 2 | Tidak ada pasal tanpa dasar hukum | LULUS | 0 |
| 3 | Tidak ada tarif tanpa periode berlaku (dan tidak tumpang tindih) | LULUS | 0 |
| 4 | Tidak ada tarif bunga dinamis yang di-hardcode di formula | LULUS | 0 |
| 5 | Tidak ada aturan dicabut/diganti yang berstatus berlaku | LULUS | 0 |
| 6 | Semua aturan yang diganti/diubah terhubung ke penggantinya | LULUS | 0 |
| 7 | Semua formula memiliki dasar perhitungan | LULUS | 0 |
| 8 | Semua persentase/nominal memiliki sumber hukum | LULUS | 0 |
| 9 | Tidak ada riwayat yang tertimpa | LULUS | 0 |
| 10 | Semua JSON valid | LULUS | 0 |
| 11 | Semua CSV memiliki header konsisten | LULUS | 0 |
| 12 | Semua relasi antar tabel valid | LULUS | 0 |
| 13 | Algoritma hitung bulan cocok dengan contoh PP 50/2022 (tambahan) | LULUS | 0 |

## Ringkasan jumlah

| Ukuran | Jumlah |
|---|---|
| Total versi aturan sanksi (semua status) | 75 |
| Total kode aturan (stabil) | 60 |
| Aturan DENDA | 28 |
| Aturan BUNGA | 34 |
| Aturan KENAIKAN | 13 |
| Entri katalog PIDANA | 25 |
| Versi aturan BERLAKU | 51 |
| Versi aturan historis (DIUBAH/DIGANTI/DICABUT) | 24 |
| Peraturan berstatus BERLAKU | 76 |
| Peraturan DIUBAH/DICABUT/DIGANTI | 9 |
| Peraturan BELUM DIVERIFIKASI | 5 |
| Record belum/sebagian terverifikasi (semua tabel, termasuk celah data) | 90 |
| Record tarif dari sinkron otomatis situs BKF | 392 |
| Versi aturan siap dipakai kalkulator | 41 |
| Record tarif bunga | 440 |
| Record pasal | 110 |
| Record referensi hukum | 90 |
| Celah data terbuka | 12 |
