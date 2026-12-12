"""Bangun turunan master database sanksi perpajakan dari JSON kanonik.

Sumber kebenaran: data/sanksi-pajak/json/*.json (diedit manusia/admin).
Keluaran (jangan diedit manual, selalu dibangun ulang):
  - data/sanksi-pajak/csv/*.csv
  - data/sanksi-pajak/MASTER_DATABASE_SANKSI_PERPAJAKAN.xlsx
  - data/sanksi-pajak/LAPORAN_VALIDASI.md

Jalankan:  python data/sanksi-pajak/scripts/build_database.py
Butuh: Python 3.10+, openpyxl. Kode keluar 1 bila ada pemeriksaan validasi yang gagal.
"""
from __future__ import annotations

import calendar
import csv
import datetime as dt
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo

ROOT = Path(__file__).resolve().parents[1]
JSON_DIR, CSV_DIR = ROOT / "json", ROOT / "csv"
XLSX = ROOT / "MASTER_DATABASE_SANKSI_PERPAJAKAN.xlsx"
REPORT = ROOT / "LAPORAN_VALIDASI.md"

# (berkas json, nama sheet/csv, nama tabel Excel)
TABLES = [
    ("master_tax_types.json", "MASTER_JENIS_PAJAK", "tJenisPajak"),
    ("master_sanction_categories.json", "MASTER_KATEGORI_SANKSI", "tKategori"),
    ("master_legal_articles.json", "MASTER_PASAL", "tPasal"),
    ("master_violations.json", "MASTER_PELANGGARAN", "tPelanggaran"),
    ("master_sanction_rules.json", "MASTER_ATURAN_SANKSI", "tAturan"),
    ("master_formulas.json", "MASTER_FORMULA", "tFormula"),
    ("dynamic_interest_rates.json", "TARIF_BUNGA", "tTarif"),
    ("interest_rate_groups.json", "KELOMPOK_TARIF_BUNGA", "tKelompokTarif"),
    ("rate_group_links.json", "RELASI_TARIF_ATURAN", "tRelasiTarif"),
    ("legal_references.json", "REFERENSI_HUKUM", "tReferensi"),
    ("regulation_history.json", "RIWAYAT_PERATURAN", "tRiwayat"),
    ("reduction_rules.json", "KETENTUAN_PENGURANGAN", "tPengurangan"),
    ("criminal_catalog.json", "KATALOG_PIDANA", "tPidana"),
    ("data_gaps.json", "DATA_BELUM_TERVERIFIKASI", "tCelah"),
    ("changelog.json", "CHANGELOG", "tChangelog"),
]

REG_STATUS = ["BERLAKU", "DIUBAH", "DICABUT", "DIGANTI", "BELUM_DIVERIFIKASI"]
VER_STATUS = ["TERVERIFIKASI", "TERVERIFIKASI_OTOMATIS", "TERVERIFIKASI_SEBAGIAN", "BELUM_TERVERIFIKASI"]
OK_STATUS = ("TERVERIFIKASI", "TERVERIFIKASI_OTOMATIS")  # otomatis = disalin dari situs resmi BKF oleh sync_tarif_fiskal.py
CATS = ["DENDA", "BUNGA", "KENAIKAN", "PIDANA"]
METHODS = ["FIXED_AMOUNT", "PERCENTAGE_OF_TAX", "MONTHLY_INTEREST", "DAILY_INTEREST", "TAX_INCREASE", "CONDITIONAL_FORMULA", "MANUAL_ASSESSMENT"]
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


# ------------------------------------------------------------------ util tanggal (dipakai pemeriksaan contoh PP 50/2022)
def add_months(d: dt.date, n: int) -> dt.date:
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    return dt.date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def count_months(start: dt.date, end: dt.date) -> int:
    """Jumlah bulan sanksi: bulan penuh dihitung dari tanggal mulai; sisa hari (bagian bulan) dihitung penuh 1 bulan."""
    if end < start:
        return 0
    k = 0
    while add_months(start, k + 1) - dt.timedelta(days=1) <= end:
        k += 1
    return k if add_months(start, k) - dt.timedelta(days=1) == end else k + 1


def d(s):
    return dt.date.fromisoformat(s) if s else None


# ------------------------------------------------------------------ muat
def load():
    data = {}
    for fn, sheet, _ in TABLES:
        doc = json.loads((JSON_DIR / fn).read_text(encoding="utf-8"))
        data[sheet] = doc
    return data


def columns(records):
    cols = []
    for r in records:
        for k in r:
            if k not in cols:
                cols.append(k)
    return cols


def cell_text(v):
    if v is None:
        return ""
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, list):
        return "; ".join(cell_text(x) for x in v)
    if isinstance(v, dict):
        return json.dumps(v, ensure_ascii=False, sort_keys=True)
    return str(v)


# ------------------------------------------------------------------ CSV
def write_csv(data):
    CSV_DIR.mkdir(exist_ok=True)
    headers = {}
    for _, sheet, _ in TABLES:
        recs = data[sheet]["records"]
        cols = columns(recs)
        headers[sheet] = cols
        with open(CSV_DIR / f"{sheet}.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(cols)
            for r in recs:
                w.writerow([cell_text(r.get(c)) for c in cols])
    return headers


# ------------------------------------------------------------------ validasi
def validate(data, csv_headers):
    R = {s: data[s]["records"] for _, s, _ in TABLES}
    rules, forms, rates, groups = R["MASTER_ATURAN_SANKSI"], R["MASTER_FORMULA"], R["TARIF_BUNGA"], R["KELOMPOK_TARIF_BUNGA"]
    refs, arts, viols, taxes = R["REFERENSI_HUKUM"], R["MASTER_PASAL"], R["MASTER_PELANGGARAN"], R["MASTER_JENIS_PAJAK"]
    crimes, reds, hist, links, gaps = R["KATALOG_PIDANA"], R["KETENTUAN_PENGURANGAN"], R["RIWAYAT_PERATURAN"], R["RELASI_TARIF_ATURAN"], R["DATA_BELUM_TERVERIFIKASI"]
    reg_ids = {r["reg_id"] for r in refs}
    grp = {g["rate_group_id"]: g for g in groups}
    sids = {r["sanction_id"] for r in rules}
    codes = {r["sanction_code"] for r in rules}
    art_ids = {a["article_id"] for a in arts}
    tax_ids = {t["tax_type_id"] for t in taxes}
    checks = []

    def check(no, name, errors):
        checks.append((no, name, errors))

    # 1 duplikasi
    e = []
    for sheet, key in [("MASTER_ATURAN_SANKSI", "sanction_id"), ("MASTER_FORMULA", "formula_id"), ("TARIF_BUNGA", "rate_id"),
                       ("MASTER_PASAL", "article_id"), ("REFERENSI_HUKUM", "reg_id"), ("KATALOG_PIDANA", "crime_id"),
                       ("MASTER_PELANGGARAN", "violation_id"), ("MASTER_JENIS_PAJAK", "tax_type_id"), ("KELOMPOK_TARIF_BUNGA", "rate_group_id"),
                       ("KETENTUAN_PENGURANGAN", "reduction_id"), ("RIWAYAT_PERATURAN", "history_id"), ("DATA_BELUM_TERVERIFIKASI", "gap_id")]:
        for k, n in Counter(r[key] for r in R[sheet]).items():
            if n > 1:
                e.append(f"{sheet}.{key} duplikat: {k}")
    for k, n in Counter((r["sanction_code"], r["rule_version"]) for r in rules).items():
        if n > 1:
            e.append(f"kode+versi duplikat: {k}")
    check(1, "Tidak ada kode duplikat", e)

    # 2 pasal tanpa dasar hukum
    e = [f"{a['article_id']}: reg_id {a['reg_id']} tidak ada" for a in arts if a["reg_id"] not in reg_ids]
    e += [f"{r['sanction_id']}: tanpa pasal/dasar hukum" for r in rules if not r.get("legal_article") or not r.get("source_reg_id")]
    e += [f"{c['crime_id']}: tanpa pasal/dasar hukum" for c in crimes if not c.get("legal_article") or not c.get("reg_id")]
    check(2, "Tidak ada pasal tanpa dasar hukum", e)

    # 3 tarif tanpa periode + tumpang tindih
    e = []
    for r in rates:
        if not r.get("tanggal_mulai_berlaku"):
            e.append(f"{r['rate_id']}: tanpa tanggal_mulai_berlaku")
        if r["rate_type"] == "KMK_BULANAN" and not r.get("tanggal_akhir_berlaku"):
            e.append(f"{r['rate_id']}: tarif KMK bulanan tanpa tanggal_akhir_berlaku")
        if r.get("tanggal_akhir_berlaku") and d(r["tanggal_akhir_berlaku"]) < d(r["tanggal_mulai_berlaku"]):
            e.append(f"{r['rate_id']}: tanggal akhir < tanggal mulai")
    by = defaultdict(list)
    for r in rates:
        if r.get("is_active"):
            by[(r["rate_group_id"], r["region_code"])].append(r)
    for key, rs in by.items():
        rs.sort(key=lambda x: x["tanggal_mulai_berlaku"])
        for a, b in zip(rs, rs[1:]):
            if a.get("tanggal_akhir_berlaku") is None or d(a["tanggal_akhir_berlaku"]) >= d(b["tanggal_mulai_berlaku"]):
                e.append(f"periode tumpang tindih {key}: {a['rate_id']} & {b['rate_id']}")
    check(3, "Tidak ada tarif tanpa periode berlaku (dan tidak tumpang tindih)", e)

    # 4 tarif dinamis tidak di-hardcode
    e = []
    fmap = {f["formula_id"]: f for f in forms}
    for r in rules:
        g = grp.get(r.get("rate_group_id") or "")
        if g and g["rate_type"] == "KMK_BULANAN":
            if not r["dynamic_rate_required"]:
                e.append(f"{r['sanction_id']}: grup KMK tetapi dynamic_rate_required = false")
            if r.get("percentage_rate") is not None:
                e.append(f"{r['sanction_id']}: tarif dinamis tertulis di percentage_rate")
            p = fmap.get(r["formula_id"], {}).get("parameters", {})
            if any(k in p for k in ("percentage", "rate", "tarif")):
                e.append(f"{r['formula_id']}: parameter memuat angka tarif untuk grup dinamis")
    check(4, "Tidak ada tarif bunga dinamis yang di-hardcode di formula", e)

    # 5 aturan dicabut tidak berstatus berlaku
    e = []
    for r in rules:
        if r["regulation_status"] == "BERLAKU" and r.get("expiration_date"):
            e.append(f"{r['sanction_id']}: BERLAKU tetapi punya expiration_date")
        if r["regulation_status"] != "BERLAKU" and not r.get("expiration_date"):
            e.append(f"{r['sanction_id']}: {r['regulation_status']} tanpa expiration_date")
    revoked = {x["reg_id"] for x in refs if x["status"] == "DICABUT"}
    e += [f"{r['sanction_id']}: BERLAKU dari peraturan dicabut" for r in rules if r["regulation_status"] == "BERLAKU" and r["source_reg_id"] in revoked]
    e += [f"{c['crime_id']}: BERLAKU tetapi punya expiration_date" for c in crimes if c["regulation_status"] == "BERLAKU" and c.get("expiration_date")]
    check(5, "Tidak ada aturan dicabut/diganti yang berstatus berlaku", e)

    # 6 pengganti terhubung
    e = []
    for r in rules:
        if r["regulation_status"] in ("DIUBAH", "DIGANTI"):
            if not r.get("replacement_regulation"):
                e.append(f"{r['sanction_id']}: {r['regulation_status']} tanpa replacement_regulation")
            else:
                for x in r["replacement_regulation"].split(";"):
                    if x.strip() not in sids:
                        e.append(f"{r['sanction_id']}: pengganti {x.strip()} tidak ada")
        elif r.get("replacement_regulation"):
            for x in r["replacement_regulation"].split(";"):
                if x.strip() not in sids:
                    e.append(f"{r['sanction_id']}: pengganti {x.strip()} tidak ada")
    for x in refs:
        if x["status"] in ("DIGANTI", "DICABUT") and x.get("diganti_oleh") and x["diganti_oleh"] not in reg_ids:
            e.append(f"{x['reg_id']}: diganti_oleh {x['diganti_oleh']} tidak ada")
        if x["status"] == "DIGANTI" and not x.get("diganti_oleh"):
            e.append(f"{x['reg_id']}: DIGANTI tanpa diganti_oleh")
    for c in crimes:
        if c["regulation_status"] in ("DIUBAH", "DIGANTI") and c.get("replacement") not in {k["crime_id"] for k in crimes}:
            e.append(f"{c['crime_id']}: pengganti tidak ada")
    check(6, "Semua aturan yang diganti/diubah terhubung ke penggantinya", e)

    # 7 formula punya dasar
    e = [f"{f['formula_id']}: tanpa base_variable" for f in forms if not f.get("base_variable")]
    e += [f"{f['formula_id']}: formula_type tidak dikenal" for f in forms if f["formula_type"] not in METHODS]
    e += [f"{f['formula_id']}: MONTHLY_INTEREST tanpa rate_group_id" for f in forms
          if f["formula_type"] == "MONTHLY_INTEREST" and not f["parameters"].get("rate_group_id")]
    e += [f"{f['formula_id']}: tanpa amount" for f in forms if f["formula_type"] == "FIXED_AMOUNT" and "amount" not in f["parameters"]]
    e += [f"{f['formula_id']}: tanpa percentage" for f in forms if f["formula_type"] in ("PERCENTAGE_OF_TAX", "TAX_INCREASE") and "percentage" not in f["parameters"]]
    check(7, "Semua formula memiliki dasar perhitungan", e)

    # 8 persentase/nominal punya sumber
    e = []
    for r in rules:
        if r.get("percentage_rate") is not None or r.get("fixed_amount") is not None:
            if r["source_reg_id"] not in reg_ids or not r.get("legal_reference_url"):
                e.append(f"{r['sanction_id']}: angka tanpa sumber/URL")
    for x in rates:
        if not x.get("sumber_resmi_url") or x["reg_id"] not in reg_ids:
            e.append(f"{x['rate_id']}: tarif tanpa sumber resmi")
    check(8, "Semua persentase/nominal memiliki sumber hukum", e)

    # 9 riwayat tidak ditimpa
    e = []
    vers = defaultdict(list)
    for r in rules:
        vers[r["sanction_code"]].append(r)
    for code, rs in vers.items():
        rs.sort(key=lambda x: x["rule_version"])
        if [x["rule_version"] for x in rs] != list(range(1, len(rs) + 1)):
            e.append(f"{code}: nomor versi tidak berurutan (ada versi hilang)")
        for a, b in zip(rs, rs[1:]):
            if not a.get("expiration_date") or d(a["expiration_date"]) >= d(b["effective_date"]):
                e.append(f"{code}: v{a['rule_version']} dan v{b['rule_version']} tumpang tindih / versi lama tidak ditutup")
    rate_ids = {x["rate_id"] for x in rates}
    e += [f"{x['rate_id']}: supersedes {x['supersedes_rate_id']} tidak ada (riwayat tarif hilang)" for x in rates
          if x.get("supersedes_rate_id") and x["supersedes_rate_id"] not in rate_ids]
    check(9, "Tidak ada riwayat yang tertimpa", e)

    # 10 JSON valid (sudah lolos saat load) + struktur
    e = [f"{s}: record_count {data[s]['record_count']} != {len(data[s]['records'])}" for _, s, _ in TABLES if data[s]["record_count"] != len(data[s]["records"])]
    check(10, "Semua JSON valid", e)

    # 11 header CSV konsisten
    e = []
    for _, sheet, _ in TABLES:
        with open(CSV_DIR / f"{sheet}.csv", encoding="utf-8", newline="") as f:
            rows = list(csv.reader(f))
        if rows[0] != csv_headers[sheet]:
            e.append(f"{sheet}: header berbeda")
        e += [f"{sheet}: baris {i} jumlah kolom salah" for i, row in enumerate(rows[1:], 2) if len(row) != len(rows[0])]
        if len(rows) - 1 != len(data[sheet]["records"]):
            e.append(f"{sheet}: jumlah baris CSV berbeda dari JSON")
    check(11, "Semua CSV memiliki header konsisten", e)

    # 12 relasi antar tabel
    e = []
    viol_ids = {v["violation_id"] for v in viols}
    for r in rules:
        for fk, pool, name in [("violation_id", viol_ids, "pelanggaran"), ("source_reg_id", reg_ids, "referensi"), ("article_id", art_ids, "pasal"),
                               ("formula_id", set(fmap), "formula")]:
            if r.get(fk) not in pool:
                e.append(f"{r['sanction_id']}: {name} {r.get(fk)} tidak ada")
        if r.get("rate_group_id") and r["rate_group_id"] not in grp:
            e.append(f"{r['sanction_id']}: kelompok tarif {r['rate_group_id']} tidak ada")
        e += [f"{r['sanction_id']}: jenis pajak {t} tidak ada" for t in r["tax_type"] if t not in tax_ids]
        if r["sanction_category"] not in CATS or r["calculation_method"] not in METHODS:
            e.append(f"{r['sanction_id']}: kategori/metode tidak dikenal")
    e += [f"{f['formula_id']}: sanction_id tidak ada" for f in forms if f["sanction_id"] not in sids]
    e += [f"{x['rate_id']}: grup/referensi tidak ada" for x in rates if x["rate_group_id"] not in grp or x["reg_id"] not in reg_ids]
    e += [f"{g['rate_group_id']}: referensi {x} tidak ada" for g in groups for x in g["legal_reg_ids"] if x not in reg_ids]
    e += [f"{l['link_id']}: relasi rusak" for l in links if l["rate_group_id"] not in grp or l["sanction_id"] not in sids or l["article_id"] not in art_ids]
    e += [f"{x['reduction_id']}: kode {c} tidak ada" for x in reds for c in x["applies_to_sanction_codes"] if c not in codes]
    e += [f"{x['reduction_id']}: referensi/pasal tidak ada" for x in reds if x["reg_id"] not in reg_ids or x["article_id"] not in art_ids]
    e += [f"{c['crime_id']}: referensi/pasal tidak ada" for c in crimes if c["reg_id"] not in reg_ids or c["article_id"] not in art_ids]
    e += [f"{c['crime_id']}: jenis pajak {t} tidak ada" for c in crimes for t in c["tax_type"] if t not in tax_ids]
    e += [f"{h['history_id']}: referensi tidak ada" for h in hist if h["reg_id"] not in reg_ids or (h.get("related_reg_id") and h["related_reg_id"] not in reg_ids)]
    e += [f"{t['tax_type_id']}: referensi tidak ada" for t in taxes if t["primary_reg_id"] not in reg_ids]
    e += [f"{v['violation_id']}: jenis pajak {t} tidak ada" for v in viols for t in v["tax_types"] if t not in tax_ids]
    e += [f"{x['reg_id']}: mengubah {m} tidak ada" for x in refs for m in x["mengubah"] if m not in reg_ids]
    any_ids = reg_ids | grp.keys() | codes | sids | tax_ids | {x["reduction_id"] for x in reds} | {x["rate_id"] for x in rates}
    e += [f"{g['gap_id']}: related {x} tidak ada" for g in gaps for x in g["related_ids"] if x not in any_ids]
    check(12, "Semua relasi antar tabel valid", e)

    # 13 tambahan: algoritma hitung bulan sesuai contoh PP 50/2022
    e = []
    for s_, e_, n in [("2022-04-05", "2023-05-10", 14), ("2022-04-05", "2024-03-20", 24), ("2022-04-05", "2022-05-04", 1), ("2022-04-05", "2022-05-05", 2)]:
        got = count_months(d(s_), d(e_))
        if got != n:
            e.append(f"count_months({s_}, {e_}) = {got}, seharusnya {n}")
    if round(100_000_000 * 1.82 / 100 * 12) != 21_840_000:
        e.append("contoh PP 50/2022 Rp100jt x 1,82% x 12 tidak cocok")
    check(13, "Algoritma hitung bulan cocok dengan contoh PP 50/2022 (tambahan)", e)

    # ringkasan
    stat = dict(
        total_versi_aturan=len(rules), total_kode_aturan=len(codes),
        denda=sum(r["sanction_category"] == "DENDA" for r in rules), bunga=sum(r["sanction_category"] == "BUNGA" for r in rules),
        kenaikan=sum(r["sanction_category"] == "KENAIKAN" for r in rules), pidana=len(crimes),
        aturan_berlaku=sum(r["regulation_status"] == "BERLAKU" for r in rules),
        aturan_historis=sum(r["regulation_status"] != "BERLAKU" for r in rules),
        peraturan_berlaku=sum(x["status"] == "BERLAKU" for x in refs),
        peraturan_diubah_dicabut_diganti=sum(x["status"] in ("DIUBAH", "DICABUT", "DIGANTI") for x in refs),
        peraturan_belum_diverifikasi=sum(x["status"] == "BELUM_DIVERIFIKASI" for x in refs),
        data_belum_terverifikasi=sum(x["verification_status"] not in OK_STATUS for x in rules + refs + crimes + reds + arts)
            + sum(x["status_verifikasi"] not in OK_STATUS for x in rates) + sum(g["status"] == "TERBUKA" for g in gaps),
        tarif_sinkron_otomatis=sum(x["status_verifikasi"] == "TERVERIFIKASI_OTOMATIS" for x in rates),
        aturan_siap_kalkulator=sum(bool(r["calculator_ready"]) for r in rules),
        tarif_bunga=len(rates), pasal=len(arts), referensi=len(refs), celah_data=sum(g["status"] == "TERBUKA" for g in gaps),
    )
    return checks, stat


def write_report(checks, stat):
    ok = all(not e for *_, e in checks)
    lines = ["# Laporan Validasi — Master Database Sanksi Perpajakan", "",
             f"Dibangun: {dt.date.today().isoformat()} oleh `scripts/build_database.py`. Status keseluruhan: **{'LULUS' if ok else 'GAGAL'}**.", "",
             "## Pemeriksaan", "", "| No | Pemeriksaan | Hasil | Temuan |", "|---|---|---|---|"]
    for no, name, e in checks:
        lines.append(f"| {no} | {name} | {'LULUS' if not e else 'GAGAL'} | {len(e)} |")
    for no, name, e in checks:
        if e:
            lines += ["", f"### Temuan pemeriksaan {no}: {name}", ""] + [f"- {x}" for x in e]
    labels = dict(total_versi_aturan="Total versi aturan sanksi (semua status)", total_kode_aturan="Total kode aturan (stabil)",
                  denda="Aturan DENDA", bunga="Aturan BUNGA", kenaikan="Aturan KENAIKAN", pidana="Entri katalog PIDANA",
                  aturan_berlaku="Versi aturan BERLAKU", aturan_historis="Versi aturan historis (DIUBAH/DIGANTI/DICABUT)",
                  peraturan_berlaku="Peraturan berstatus BERLAKU", peraturan_diubah_dicabut_diganti="Peraturan DIUBAH/DICABUT/DIGANTI",
                  peraturan_belum_diverifikasi="Peraturan BELUM DIVERIFIKASI",
                  data_belum_terverifikasi="Record belum/sebagian terverifikasi (semua tabel, termasuk celah data)",
                  aturan_siap_kalkulator="Versi aturan siap dipakai kalkulator", tarif_sinkron_otomatis="Record tarif dari sinkron otomatis situs BKF", tarif_bunga="Record tarif bunga", pasal="Record pasal",
                  referensi="Record referensi hukum", celah_data="Celah data terbuka")
    lines += ["", "## Ringkasan jumlah", "", "| Ukuran | Jumlah |", "|---|---|"] + [f"| {labels[k]} | {v} |" for k, v in stat.items()]
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    return ok


# ------------------------------------------------------------------ XLSX
HEAD_FILL = PatternFill("solid", fgColor="1F2A44")
HEAD_FONT = Font(bold=True, color="FFFFFF")
LISTS = {
    "regulation_status": REG_STATUS, "status": REG_STATUS + ["TERBUKA", "SELESAI"], "verification_status": VER_STATUS,
    "status_verifikasi": VER_STATUS, "sanction_category": CATS, "calculation_method": METHODS, "formula_type": METHODS,
    "tax_category": ["PUSAT", "DAERAH"], "calculator_ready": ["TRUE", "FALSE"], "dynamic_rate_required": ["TRUE", "FALSE"],
    "is_active": ["TRUE", "FALSE"], "rate_type": ["KMK_BULANAN", "TETAP_UU", "TETAP_PP"],
}
FK_LISTS = {  # kolom -> (sheet sumber, kolom pertama sheet itu)
    ("MASTER_ATURAN_SANKSI", "violation_id"): "MASTER_PELANGGARAN",
    ("MASTER_ATURAN_SANKSI", "rate_group_id"): "KELOMPOK_TARIF_BUNGA",
    ("MASTER_ATURAN_SANKSI", "source_reg_id"): "REFERENSI_HUKUM",
    ("MASTER_ATURAN_SANKSI", "article_id"): "MASTER_PASAL",
    ("TARIF_BUNGA", "rate_group_id"): "KELOMPOK_TARIF_BUNGA",
    ("TARIF_BUNGA", "reg_id"): "REFERENSI_HUKUM",
    ("MASTER_PASAL", "reg_id"): "REFERENSI_HUKUM",
    ("KATALOG_PIDANA", "reg_id"): "REFERENSI_HUKUM",
    ("RIWAYAT_PERATURAN", "reg_id"): "REFERENSI_HUKUM",
    ("KETENTUAN_PENGURANGAN", "reg_id"): "REFERENSI_HUKUM",
}
WIDE = {"violation_description", "applicable_condition", "exception_condition", "reduction_condition", "notes", "catatan", "description",
        "ringkasan", "perbuatan", "judul", "expression_text", "version_selection_basis", "parameters", "impact", "next_action"}


def xl_value(col, v):
    if isinstance(v, str) and DATE_RE.match(v) and ("date" in col or "tanggal" in col or col in ("valid_from", "valid_to", "created", "last_reviewed")):
        return dt.date.fromisoformat(v)
    if isinstance(v, (list, dict)):
        return cell_text(v)
    return v


def readme_rows(stat, ok):
    return [
        ["MASTER DATABASE SANKSI PERPAJAKAN INDONESIA"],
        ["Versi skema", "1.0.0"],
        ["Dibangun", dt.date.today().isoformat()],
        ["Status validasi", "LULUS" if ok else "GAGAL — lihat LAPORAN_VALIDASI.md"],
        ["Sumber kebenaran", "data/sanksi-pajak/json/*.json. Workbook ini dibangun ulang otomatis; jangan edit manual (perubahan akan hilang)."],
        [],
        ["Sheet", "Isi"],
        ["MASTER_JENIS_PAJAK", "Jenis pajak pusat & daerah"],
        ["MASTER_KATEGORI_SANKSI", "DENDA, BUNGA, KENAIKAN, PIDANA"],
        ["MASTER_PASAL", "Pasal/ayat/huruf per UU sumber (riwayat rumusan tidak ditimpa)"],
        ["MASTER_PELANGGARAN", "Jenis pelanggaran"],
        ["MASTER_ATURAN_SANKSI", "Aturan sanksi berversi: sanction_code stabil, sanction_id = kode/versi"],
        ["MASTER_FORMULA", "Formula terstruktur (formula_type + parameters), tanpa eval"],
        ["TARIF_BUNGA", "Tarif bunga per periode (KMK bulanan, tetap UU, tetap PP); tidak pernah ditimpa"],
        ["KELOMPOK_TARIF_BUNGA", "Kelompok tarif (mis. acuan+5%/12) dan pasal yang memakainya"],
        ["RELASI_TARIF_ATURAN", "Relasi kelompok tarif ↔ versi aturan ↔ pasal"],
        ["REFERENSI_HUKUM", "Peraturan sumber dan statusnya"],
        ["RIWAYAT_PERATURAN", "Peristiwa perubahan/pencabutan (append-only)"],
        ["KETENTUAN_PENGURANGAN", "Pengurangan, penghapusan, pengecualian, pembatasan"],
        ["KATALOG_PIDANA", "Ancaman pidana — informasi saja, tidak dihitung"],
        ["DATA_BELUM_TERVERIFIKASI", "Celah data & tindak lanjut"],
        ["CHANGELOG", "Riwayat perubahan database"],
        [],
        ["Ringkasan", ""],
    ] + [[k, v] for k, v in stat.items()] + [
        [],
        ["Penafian", "Database riset; bukan nasihat pajak. Selalu cocokkan dengan naskah resmi. Tarif bunga KUP berubah tiap bulan (KMK) dan WAJIB diinput admin dari sumber resmi."],
    ]


def write_xlsx(data, stat, ok):
    wb = Workbook()
    ws = wb.active
    ws.title = "README"
    for row in readme_rows(stat, ok):
        ws.append(row)
    ws["A1"].font = Font(bold=True, size=14)
    for c in ("A7", "B7", "A24"):
        ws[c].font = Font(bold=True)
    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 120
    for row in ws.iter_rows():
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")

    for _, sheet, tname in TABLES:
        recs = data[sheet]["records"]
        cols = columns(recs)
        s = wb.create_sheet(sheet)
        s.append(cols)
        for r in recs:
            s.append([xl_value(c, r.get(c)) for c in cols])
        last = get_column_letter(len(cols))
        n = len(recs) + 1
        tab = Table(displayName=tname, ref=f"A1:{last}{max(n, 2)}")
        tab.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showRowStripes=True)
        s.add_table(tab)
        s.freeze_panes = "B2"
        for i, c in enumerate(cols, 1):
            h = s.cell(row=1, column=i)
            h.fill, h.font = HEAD_FILL, HEAD_FONT
            s.column_dimensions[get_column_letter(i)].width = 60 if c in WIDE else min(max(12, len(c) + 2), 40)
            for row in range(2, n + 1):
                cell = s.cell(row=row, column=i)
                if isinstance(cell.value, dt.date):
                    cell.number_format = "yyyy-mm-dd"
                if c in WIDE:
                    cell.alignment = Alignment(wrap_text=True, vertical="top")
            col_letter = get_column_letter(i)
            rng = f"{col_letter}2:{col_letter}{n + 200}"  # ruang untuk baris baru
            if c in LISTS:
                dv = DataValidation(type="list", formula1='"' + ",".join(LISTS[c]) + '"', allow_blank=True, showErrorMessage=True)
                s.add_data_validation(dv)
                dv.add(rng)
            elif (sheet, c) in FK_LISTS:
                src = FK_LISTS[(sheet, c)]
                dv = DataValidation(type="list", formula1=f"={src}!$A$2:$A$1000", allow_blank=True, showErrorMessage=True)
                s.add_data_validation(dv)
                dv.add(rng)
            elif c == "tarif_per_bulan":
                dv = DataValidation(type="decimal", operator="between", formula1="0", formula2="10", allow_blank=False, showErrorMessage=True,
                                    error="Tarif per bulan dalam persen (0-10).")
                s.add_data_validation(dv)
                dv.add(rng)
    wb.save(XLSX)


def write_calculator_bundle(data):
    """Berkas ringkas untuk kalkulator web (kalkulator-denda-pajak.html): hanya kolom yang dipakai mesin hitung."""
    rules = [dict(id=r["sanction_id"], code=r["sanction_code"], v=r["rule_version"], cat=r["sanction_category"], method=r["calculation_method"],
                  base=r["calculation_base"], fixed=r["fixed_amount"], pct=r["percentage_rate"], rg=r["rate_group_id"], maxm=r["maximum_period"],
                  eff=r["effective_date"], exp=r["expiration_date"], status=r["regulation_status"], ready=bool(r["calculator_ready"]),
                  pasal=r["legal_article"], ayat=r["legal_paragraph"], huruf=r["legal_letter"], legal=r["legal_basis"], url=r["legal_reference_url"],
                  region=r["region_code"], name=r["violation_name"], cond=r["applicable_condition"], start=r["period_start_event"],
                  end=r["period_end_event"], ver=r["verification_status"], notes=r["notes"])
             for r in data["MASTER_ATURAN_SANKSI"]["records"]]
    groups = {g["rate_group_id"]: g for g in data["KELOMPOK_TARIF_BUNGA"]["records"]}
    rates = [dict(g=x["rate_group_id"], region=x["region_code"], s=x["tanggal_mulai_berlaku"], e=x["tanggal_akhir_berlaku"], v=x["tarif_per_bulan"],
                  kmk=x["nomor_KMK"], url=x["sumber_resmi_url"], st=x["status_verifikasi"])
             for x in data["TARIF_BUNGA"]["records"] if x.get("is_active") and groups[x["rate_group_id"]]["is_sanction"]]
    kmk_end = max((x["e"] for x in rates if x["e"] and x["g"].startswith("RG-KUP-ACUAN")), default=None)
    bundle = dict(schema=1, built=dt.date.today().isoformat(), kmk_rates_through=kmk_end,
                  note="Dibangun otomatis dari json/ oleh scripts/build_database.py. Jangan diedit manual.", rules=rules, rates=rates)
    (ROOT / "kalkulator.json").write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")


def main():
    data = load()
    headers = write_csv(data)
    checks, stat = validate(data, headers)
    ok = write_report(checks, stat)
    write_xlsx(data, stat, ok)
    if ok:
        write_calculator_bundle(data)
    for no, name, e in checks:
        print(f"[{'OK ' if not e else 'ERR'}] {no:>2}. {name}" + (f" — {len(e)} temuan" if e else ""))
        for x in e[:10]:
            print("       -", x)
    print(json.dumps(stat, ensure_ascii=False))
    print("Ditulis:", XLSX.name, REPORT.name, f"csv/ ({len(TABLES)} berkas)")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
