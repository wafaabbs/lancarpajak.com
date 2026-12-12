# Dokumentasi Master Database Sanksi Perpajakan Indonesia

Versi skema 1.0.0 · riset per 12 Desember 2026 · folder `data/sanksi-pajak/`

Database ini adalah **fondasi data** untuk kalkulator denda & sanksi pajak LancarPajak. Belum ada kalkulator/antarmuka di sini. Database ini memuat aturan sanksi administratif (denda, bunga, kenaikan) yang bisa dihitung, katalog pidana yang **tidak** dihitung, tarif bunga dinamis, dan sumber hukum tiap angka.

> Bukan nasihat pajak. Setiap angka bersumber dari naskah resmi yang dicantumkan. Yang belum bisa dipastikan diberi tanda `TERVERIFIKASI_SEBAGIAN` atau `BELUM_TERVERIFIKASI` dan dicatat di `data_gaps.json`.

---

## 1. Struktur folder

| Path | Isi | Diedit manual? |
|---|---|---|
| `json/*.json` | **Sumber kebenaran** (15 tabel) | Ya, satu-satunya yang diedit |
| `csv/*.csv` | Turunan, satu CSV per tabel (UTF-8, koma) | Tidak, dibangun ulang |
| `MASTER_DATABASE_SANKSI_PERPAJAKAN.xlsx` | Turunan: README + 15 sheet, Excel Table, filter, freeze pane, dropdown validasi | Tidak, dibangun ulang |
| `LAPORAN_VALIDASI.md` | Hasil 13 pemeriksaan + ringkasan jumlah | Tidak, dibangun ulang |
| `kalkulator.json` | Bundel ringkas (aturan + tarif aktif) yang dimuat halaman `kalkulator-denda-pajak.html`; mesin hitungnya `core/sanctions.js` | Tidak, dibangun ulang (hanya bila validasi LULUS) |
| `scripts/build_database.py` | Membangun CSV, XLSX, dan laporan dari JSON | — |
| `scripts/sync_tarif_fiskal.py` + `scripts/sync_config.json` | Sinkron otomatis tarif KMK dari situs BKF (lihat §6) | Config saja |
| `LAPORAN_SINKRON_TARIF.md` | Hasil sinkron terakhir + daftar konflik | Tidak |

Bangun ulang setelah mengubah JSON:

```
python data/sanksi-pajak/scripts/build_database.py
```

Butuh Python 3.10+ dan `openpyxl`. Skrip keluar dengan kode 1 bila ada pemeriksaan yang gagal. Jangan commit hasil build yang gagal.

Setiap berkas JSON berbentuk `{dataset, schema_version, last_reviewed, description, record_count, records: [...]}`.

## 2. Tabel dan relasi

| JSON | Sheet | Kunci | Isi |
|---|---|---|---|
| `master_tax_types.json` | MASTER_JENIS_PAJAK | `tax_type_id` | 31 jenis pajak (pusat & daerah), cara pemungutan, `region_dependent` |
| `master_sanction_categories.json` | MASTER_KATEGORI_SANKSI | `category_id` | DENDA, BUNGA, KENAIKAN, PIDANA (`calculable_by_app`) |
| `master_legal_articles.json` | MASTER_PASAL | `article_id` | Pasal/ayat/huruf **per UU sumber** (rumusan lama tidak ditimpa) |
| `master_violations.json` | MASTER_PELANGGARAN | `violation_id` | Jenis pelanggaran dan jenis pajak terkait |
| `master_sanction_rules.json` | MASTER_ATURAN_SANKSI | `sanction_id` | Aturan sanksi berversi (inti database) |
| `master_formulas.json` | MASTER_FORMULA | `formula_id` | Formula terstruktur, 1:1 dengan versi aturan |
| `interest_rate_groups.json` | KELOMPOK_TARIF_BUNGA | `rate_group_id` | Kelompok tarif, misalnya `(acuan + 5%) / 12` |
| `dynamic_interest_rates.json` | TARIF_BUNGA | `rate_id` | Tarif per periode per kelompok |
| `rate_group_links.json` | RELASI_TARIF_ATURAN | `link_id` | Kelompok tarif ↔ versi aturan ↔ pasal |
| `legal_references.json` | REFERENSI_HUKUM | `reg_id` | Peraturan sumber, status, URL resmi |
| `regulation_history.json` | RIWAYAT_PERATURAN | `history_id` | Peristiwa perubahan (append-only) |
| `reduction_rules.json` | KETENTUAN_PENGURANGAN | `reduction_id` | Pengecualian, pengurangan, pembatasan |
| `criminal_catalog.json` | KATALOG_PIDANA | `crime_id` | Ancaman pidana (informasi saja) |
| `data_gaps.json` | DATA_BELUM_TERVERIFIKASI | `gap_id` | Celah data dan tindak lanjutnya |
| `changelog.json` | CHANGELOG | `change_id` | Riwayat perubahan database |

Relasi utama:

```
REFERENSI_HUKUM ─┬─< MASTER_PASAL ─< MASTER_ATURAN_SANKSI >─ MASTER_PELANGGARAN >─ MASTER_JENIS_PAJAK
                 │                          │   │
                 │                          │   └─ 1:1 ─ MASTER_FORMULA
                 │                          └─ rate_group_id ─ KELOMPOK_TARIF_BUNGA ─< TARIF_BUNGA
                 ├─< RIWAYAT_PERATURAN
                 ├─< KETENTUAN_PENGURANGAN (applies_to_sanction_codes → sanction_code)
                 └─< KATALOG_PIDANA
```

## 3. Kode dan versi aturan

**`sanction_code` stabil**, tidak pernah berubah arti: `{UU}-{KATEGORI}-{PASAL}-{AYAT}[-{HURUF|VARIAN}]`

- `{UU}`: `KUP`, `PBB`, `PD` (pajak daerah, nomor pasal PP 35/2023).
- `{PASAL}`: 3 digit, dengan huruf sisipan bila ada (`013`, `017C`, `044B`).
- `{AYAT}`: 2 digit + huruf ayat sisipan (`02`, `02A` = ayat 2a, `05D` = ayat 5d).
- Segmen terakhir: huruf pasal (`-A` = huruf a), atau varian bila satu ayat memuat beberapa besaran (`KUP-DENDA-007-01-MPPN`, `-MLAIN`, `-TBADAN`, `-TOP`).

**`sanction_id` = `sanction_code/v{n}`**. Bila besaran berubah tetapi pasalnya sama, dibuat versi baru (misalnya `KUP-DENDA-025-09/v1` 50% → `/v2` 30%). Bila jenis sanksinya berubah (kenaikan menjadi bunga), dibuat **kode baru** dan versi lama diberi `replacement_regulation` (misalnya `KUP-KENAIKAN-013-03-A/v1` → `KUP-BUNGA-013-03-A/v1`).

Aturan versi:

- Versi lama **tidak pernah dihapus atau ditimpa**. Statusnya menjadi `DIUBAH`/`DIGANTI`/`DICABUT` dan `expiration_date` diisi.
- Periode versi satu kode tidak boleh tumpang tindih (pemeriksaan 9).
- `version_selection_basis` menjelaskan cara memilih versi untuk kasus historis. Contoh: untuk perubahan UU HPP, PP 50/2022 Pasal 71 memakai **tanggal terbit ketetapan/keputusan**. Untuk perubahan UU Cipta Kerja, aturan peralihannya (PMK 18/PMK.03/2021) belum diverifikasi, jadi semua versi `2%/bulan` ditandai `calculator_ready = false`.

Kode pidana memakai pola yang sama dengan kategori `PIDANA` (misalnya `KUP-PIDANA-039A`) dan disimpan terpisah di KATALOG_PIDANA.

Catatan: `PBB-DENDA-011-03` dinamai "denda administrasi 2% sebulan" oleh UU PBB, tetapi mekanismenya per bulan. Karena itu kategorinya `BUNGA` sementara kodenya mengikuti istilah UU.

## 4. Field aturan sanksi (MASTER_ATURAN_SANKSI)

Semua field yang diminta spesifikasi tersedia. Selain itu ada beberapa field tambahan:

| Field | Arti |
|---|---|
| `sanction_id`, `sanction_code`, `rule_version` | Identitas versi (lihat §3) |
| `tax_category` / `tax_type` | PUSAT/DAERAH; daftar `tax_type_id` |
| `sanction_category` | DENDA / BUNGA / KENAIKAN |
| `legal_basis`, `source_reg_id` | Teks dasar hukum + UU/PP yang menetapkan **rumusan versi ini** |
| `legal_article`, `legal_paragraph`, `legal_letter`, `article_id` | Pasal, ayat, huruf |
| `violation_*`, `applicable_taxpayer`, `applicable_condition` | Pelanggaran dan syarat berlakunya |
| `calculation_method`, `calculation_base` | Jenis formula dan nama variabel dasar (misalnya `DPP`, `pajak_kurang_dibayar`) |
| `fixed_amount`, `percentage_rate` | Hanya untuk besaran tetap. **Kosong** untuk tarif KMK dinamis |
| `dynamic_rate_required`, `rate_group_id` | `true` bila tarif harus diambil dari TARIF_BUNGA |
| `period_start_event`, `period_end_event`, `maximum_period` | Titik awal/akhir bunga sesuai bunyi pasal; batas bulan |
| `rounding_method` | `TIDAK_DIATUR_UU` (lihat GAP-008) |
| `exception_condition`, `reduction_condition` | Ringkasan; detail di KETENTUAN_PENGURANGAN |
| `regulation_status`, `effective_date`, `expiration_date`, `replacement_regulation` | Riwayat |
| `region_code` | `ID` = nasional pusat; `NASIONAL` = ketentuan PP pajak daerah yang belum diturunkan ke wilayah |
| `calculator_ready` | `true` hanya bila formula lengkap, berlaku, tidak bergantung Perda, dan rumusannya terverifikasi |
| `verification_status`, `last_reviewed`, `notes` | Status riset |

## 5. Formula (tanpa eval)

`expression_text` hanya **deskripsi untuk manusia**. Kalkulator **wajib** membaca `formula_type` + `parameters` dan menjalankan logika yang ditulis di kode, bukan mengevaluasi string.

| formula_type | Parameter | Hitungan |
|---|---|---|
| `FIXED_AMOUNT` | `amount` | `amount × jumlah_pelanggaran` |
| `PERCENTAGE_OF_TAX` | `percentage` (+ `multiplier` untuk 44B) | `percentage/100 × dasar` |
| `TAX_INCREASE` | `percentage` | `percentage/100 × dasar` |
| `MONTHLY_INTEREST` | `rate_group_id`, `max_months`, `month_counting`, `start_event`, `end_event`, `rate_lookup` | `dasar × tarif/100 × min(bulan, max_months)` |
| `MANUAL_ASSESSMENT` | — | Tidak dihitung (Perda/proses hukum) |
| `DAILY_INTEREST`, `CONDITIONAL_FORMULA` | — | Disediakan di enum; belum ada aturan yang memakainya |

### 5.1 Tarif bunga: diambil pada tanggal mulai penghitungan

Sesuai UU KUP (Pasal 8(2b), 9(2c), 13(2b), 13(3c), 19(4)) dan contoh PP 50/2022, satu tarif dipakai untuk seluruh masa: **tarif KMK yang berlaku pada tanggal dimulainya penghitungan sanksi** dikalikan jumlah bulan. Tarif tidak dihitung bulan per bulan.

```
tarif = TARIF_BUNGA where rate_group_id = X
                     and region_code = (ID | kode wilayah)
                     and is_active = true
                     and tanggal_mulai_berlaku <= tanggal_mulai <= tanggal_akhir_berlaku (atau akhir kosong)
```

Bila tidak ada baris yang cocok (periode belum diinput), kalkulator **harus menolak menghitung** dan menampilkan pesan, bukan memakai tarif terdekat.

Pengecualian peralihan: bunga Pasal 13(3b) pada SKPKB yang terbit sejak 29 Okt 2021 dengan penghitungan dimulai sebelum 29 Okt 2021 memakai tarif periode **29–31 Oktober 2021** (`RATE-2021-10B-ACUAN-20`; KMK 488 Diktum KEDELAPAN; PP 50/2022 Pasal 71).

Contoh resmi PP 50/2022: Rp100.000.000 × 1,82% × 12 bulan = **Rp21.840.000**.

### 5.2 Menghitung jumlah bulan ("bagian dari bulan dihitung penuh 1 bulan")

Dari tanggal mulai S, hitung bulan penuh (S s.d. S + n bulan − 1 hari). Sisa hari dihitung 1 bulan.

| Periode | Bulan | Sumber |
|---|---|---|
| 5 Apr 2022 – 10 Mei 2023 | 14 | contoh PP 50/2022 |
| 5 Apr 2022 – 20 Mar 2024 | 24 | contoh PP 50/2022 |

Implementasi acuan ada di `count_months()` dalam `scripts/build_database.py` dan diuji pada pemeriksaan 13. Dua hal belum dipastikan dari sumber resmi: penentuan S yang tepat untuk tiap `start_event` (hari jatuh tempo atau hari sesudahnya) dan penanganan tanggal 29–31. Kalkulator sebaiknya meminta tanggal mulai dan tanggal akhir dari pengguna serta menampilkan asumsinya.

Batas `max_months` diterapkan setelah bulan dihitung. Untuk versi UU 28/2007 (`maximum_period` kosong), tidak ada batas. Untuk itu ada informasi pengurangan PP 50/2022 Pasal 39 (RED-006).

### 5.3 Aturan "sanksi tertinggi saja"

KUP Pasal 13(3a) (RED-005): atas PPN/PPnBM hasil pemeriksaan 13(1) a dan c, hitung bunga (`KUP-BUNGA-013-02`) dan kenaikan (`KUP-KENAIKAN-013-03-C`), lalu terapkan hanya yang tertinggi.

## 6. Tarif bunga dinamis

- Kelompok KUP (KMK berbasis suku bunga acuan, berlaku sejak 2 Nov 2020):
  - `RG-KUP-ACUAN-00` untuk 19(1)–(3)
  - `-05` untuk 8(2),(2a), 9(2a),(2b), 14(3)
  - `-10` untuk 8(5)
  - `-15` untuk 13(2),(2a)
  - `-20` untuk 13(3b), sejak 29 Okt 2021
  - `RG-KUP-IMBALAN` untuk imbalan bunga (bukan sanksi, `is_sanction = false`)
- Tarif tetap: `RG-KUP-TETAP-2PCT-2007` (2%/bulan, 1 Jan 2008–1 Nov 2020), `RG-PBB-TETAP-2PCT`, dan `RG-PD-*` (PP 35/2023: 1%, 1,8%, 2,2%, 0,6%; dapat ditinjau Menteri tiap ≤2 tahun, Pasal 106).
- Satu KMK menghasilkan beberapa baris, satu per kelompok. Field yang wajib diisi mengikuti spesifikasi (`rate_id`, `jenis_pajak`, `dasar_hukum`, `pasal`, `ayat`, `tarif_per_bulan`, periode, `nomor_KMK`, `tanggal_KMK`, `tanggal_publikasi`, `sumber_resmi_url`, `tanggal_input`, `status_verifikasi`, `catatan`), ditambah `rate_group_id`, `region_code`, `record_version`, `supersedes_rate_id`, `is_active`.

### Sinkron otomatis (utama)

Tarif KUP diperbarui otomatis oleh `scripts/sync_tarif_fiskal.py`, yang membaca halaman resmi BKF Kemenkeu `https://fiskal.kemenkeu.go.id/informasi-publik/kmk-tarif-bunga?date=YYYY-MM-DD`. Halaman itu memuat nomor KMK, periode berlaku, link PDF salinan KMK, dan tabel tarif per kelompok pasal. GitHub Actions (`.github/workflows/sync-tarif-bunga.yml`) menjalankannya setiap hari pukul 07:17 WIB untuk 4 bulan terakhir sampai bulan depan. Bisa juga dijalankan manual lewat tombol "Run workflow".

- **Bulan baru:** ditambahkan dengan `status_verifikasi = TERVERIFIKASI_OTOMATIS`, `input_by = sync-fiskal-kemenkeu`, dan `sumber_resmi_url` = PDF KMK. Referensi KMK dan entri changelog ikut dibuat. Database dibangun ulang dan divalidasi, lalu di-commit oleh bot.
- **Bulan yang sudah ada:** tidak pernah ditimpa. Bila angka atau pemecahan periodenya berbeda dari situs, dicatat sebagai konflik di `LAPORAN_SINKRON_TARIF.md`, dan workflow **gagal** sehingga GitHub mengirim notifikasi. Setelah dikaji, catat keputusannya di `scripts/sync_config.json` → `acknowledged_conflicts`.
- **Halaman berubah format, ada baris pasal tak dikenal, atau validasi gagal:** workflow gagal tanpa menulis data.
- **Pemetaan ke kelompok tarif** memakai teks pasal, bukan urutan baris.
- **Konflik yang sudah dikaji:** Oktober 2021. Situs menampilkan KMK 54/KM.10/2021 untuk 1–31 Oktober, sedangkan database memakai KMK 488/KMK.010/2021 yang memecah 1–28 dan 29–31 Oktober serta menambah kelompok 13(3b). Database dipertahankan.
- **Nomor KMK** ditulis sesuai situs, dan formatnya kadang berbeda dari naskah. Contohnya `488/KM.10/2021` di situs ditulis `488/KMK.010/2021` di naskah. Untuk keperluan hukum, cek PDF-nya.

Cek ulang seluruh riwayat secara manual: `python data/sanksi-pajak/scripts/sync_tarif_fiskal.py --dry-run` (default mulai Nov 2020).

### Prosedur admin: menambah tarif secara manual (cadangan, misalnya untuk November 2020)

1. Ambil KMK resmi bulan itu (fiskal.kemenkeu.go.id atau pajak.go.id). Jangan memakai angka dari blog atau media.
2. Tambahkan referensi `REG-KMK-<nomor>` di `legal_references.json` (nomor, tanggal penetapan, URL).
3. Tambahkan satu baris per kelompok di `dynamic_interest_rates.json`, dengan `rate_id = RATE-YYYY-MM-ACUAN-xx`, periode tanggal 1 s.d. akhir bulan, dan `input_by` diisi nama admin.
4. Tambahkan entri di `changelog.json`. Bila periode itu tercatat sebagai celah di `data_gaps.json`, perbarui celahnya.
5. Jalankan build dan pastikan LULUS.

### Prosedur koreksi tarif (tidak boleh menimpa)

Set baris lama `is_active = false`, lalu tambahkan baris baru dengan `record_version` + 1 dan `supersedes_rate_id` = id lama, serta alasan koreksi di `catatan`. Pemeriksaan 3 memastikan periode yang aktif tidak tumpang tindih. Pemeriksaan 9 memastikan baris yang digantikan masih ada.

## 7. Menambah atau mengubah peraturan

1. Tambahkan peraturan baru di `legal_references.json`. Ubah `status` peraturan lama (`DIUBAH`/`DIGANTI`/`DICABUT`) dan isi `diganti_oleh` bila relevan. Jangan menghapus record.
2. Tambahkan peristiwa di `regulation_history.json` (`DIUBAH_OLEH`, `DICABUT_OLEH`, `KETENTUAN_PERALIHAN`, ...).
3. Untuk setiap aturan sanksi yang terdampak:
   - Tutup versi lama dengan mengisi `expiration_date` (sehari sebelum aturan baru berlaku), mengubah `regulation_status`, dan mengisi `replacement_regulation`.
   - Tambahkan versi baru (`rule_version` + 1) atau kode baru, beserta formula `F-<sanction_id>`.
   - Tambahkan pasal baru di `master_legal_articles.json` dengan `article_id = ART-<REG>-P<pasal>-A<ayat>-H<huruf>`.
4. Isi `version_selection_basis` berdasarkan ketentuan peralihan. Bila belum jelas, set `calculator_ready = false`.
5. Tambahkan entri `changelog.json`, lalu jalankan build.

Untuk pajak daerah, setiap Perda dicatat sebagai referensi tersendiri dengan kode wilayah Kemendagri. Aturan turunannya memakai `region_code` wilayah tersebut. `REG-PERDA-WILAYAH` hanya placeholder.

## 8. Validasi (LAPORAN_VALIDASI.md)

| No | Pemeriksaan |
|---|---|
| 1 | Tidak ada kode duplikat (semua kunci + pasangan kode/versi) |
| 2 | Tidak ada pasal tanpa dasar hukum |
| 3 | Tidak ada tarif tanpa periode; tarif KMK punya tanggal akhir; periode aktif tidak tumpang tindih |
| 4 | Tarif dinamis tidak di-hardcode (`percentage_rate` kosong, parameter formula tanpa angka tarif) |
| 5 | Aturan dicabut/diganti tidak berstatus berlaku |
| 6 | Aturan yang diganti/diubah terhubung ke pengganti yang ada |
| 7 | Formula punya dasar dan parameter wajib |
| 8 | Setiap persentase/nominal/tarif punya sumber hukum + URL |
| 9 | Riwayat tidak tertimpa (versi berurutan, tidak tumpang tindih, baris tarif yang digantikan masih ada) |
| 10 | JSON valid dan `record_count` cocok |
| 11 | Header CSV konsisten dan jumlah baris cocok |
| 12 | Semua relasi antar tabel valid |
| 13 | (Tambahan) Algoritma hitung bulan cocok dengan contoh PP 50/2022 |

Validator sudah diuji dengan data yang sengaja dirusak (duplikat, tarif tanpa tanggal akhir, tarif di-hardcode, versi historis berstatus berlaku, pengganti hilang, FK rusak). Setiap kerusakan tertangkap oleh pemeriksaan yang sesuai.

## 9. Sumber utama yang dibaca langsung

| Peraturan | Sumber resmi |
|---|---|
| UU 28/2007 (KUP perubahan ketiga) | https://peraturan.go.id/id/uu-no-28-tahun-2007 |
| UU 11/2020 Cipta Kerja, Pasal 113 | https://peraturan.go.id/id/uu-no-11-tahun-2020 |
| UU 7/2021 HPP | https://peraturan.go.id/id/uu-no-7-tahun-2021 · https://peraturan.bpk.go.id/Details/185162 |
| UU 6/2023 (Perppu 2/2022) | https://peraturan.go.id/id/uu-no-6-tahun-2023 |
| PP 50/2022 | https://peraturan.go.id/id/pp-no-50-tahun-2022 |
| KMK 488/KMK.010/2021 | https://www.pajak.go.id/peraturan/53ZW4CyKY1 |
| KMK 9/MK/EF.2/2026 (Mar 2026) | https://fiskal.kemenkeu.go.id/files/bunga/file/1772268359_tarif_bunga_maret_2026.pdf |
| KMK 40/MK/EF.2/2026 (Sep 2026) | https://www.pajak.go.id/id/peraturan/09lJxM01qL-40-mk-ef-2-2026 |
| KMK 57/MK/EF.2/2026 (Des 2026) | https://pajak.go.id/id/peraturan/o0lEWpO1DZ-57-mk-ef-2-2026 |
| UU 12/1985 PBB, UU 12/1994 | https://peraturan.go.id/id/uu-no-12-tahun-1985 · https://peraturan.go.id/id/uu-no-12-tahun-1994 |
| UU 1/2022 HKPD | https://peraturan.go.id/id/uu-no-1-tahun-2022 |
| PP 35/2023 KUPDRD | https://peraturan.go.id/id/pp-no-35-tahun-2023 |

## 10. Keterbatasan (ringkas, detail di `data_gaps.json`)

- **Tarif KMK sudah lengkap untuk Desember 2020 – Desember 2026** dan diperbarui otomatis setiap hari. Yang tersisa hanya November 2020 (GAP-001), karena tidak tersedia di situs BKF. Kalkulator tetap harus menolak menghitung bunga untuk periode yang kosong, misalnya bulan depan sebelum KMK-nya terbit.
- Versi historis berbasis 2%/bulan (sebelum 2 Nov 2020) belum siap kalkulator, karena aturan peralihannya (PMK 18/2021) belum dibaca.
- Jatuh tempo pembayaran/pelaporan (PMK 81/2024) belum dipetakan. Kalkulator harus meminta tanggal dari pengguna.
- Metode pembulatan tidak diatur dalam UU yang dipetakan.
- Pajak daerah masih pada tingkat nasional (PP 35/2023). Belum ada Perda per wilayah, dan denda SPTPD (Pasal 70) sepenuhnya bergantung pada Perda.
- PBB sektor P5L: cara menghitung bagian bulan belum diatur dalam UU. Sanksi UU PPN di luar KUP belum ditelusuri.
- Bea cukai sengaja tidak dicakup.
