"""Sinkron otomatis tarif bunga KMK dari situs resmi BKF Kemenkeu ke dynamic_interest_rates.json.

Sumber: https://fiskal.kemenkeu.go.id/informasi-publik/kmk-tarif-bunga?date=YYYY-MM-DD
(per bulan: nomor KMK, periode berlaku, link PDF salinan KMK, tabel tarif per kelompok pasal).

Aturan:
- Bulan yang belum ada di database -> ditambahkan (status_verifikasi = TERVERIFIKASI_OTOMATIS) + referensi KMK + changelog.
- Bulan yang sudah ada -> TIDAK PERNAH ditimpa. Bila angka berbeda, dicatat sebagai konflik.
  Konflik yang sudah dikaji manusia didaftarkan di scripts/sync_config.json (acknowledged_conflicts).
- Format halaman berubah / baris pasal tidak dikenal -> berhenti dengan error, tanpa menulis apa pun.
- Setelah ada perubahan, build_database.py dijalankan; bila validasi gagal, kode keluar 1.

Jalankan:  python data/sanksi-pajak/scripts/sync_tarif_fiskal.py [--dry-run] [--from YYYY-MM]
Kode keluar: 0 = sukses (ada/tidak ada perubahan), 1 = error/validasi gagal, 2 = konflik baru perlu dikaji.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JSON_DIR = ROOT / "json"
CONFIG = Path(__file__).with_name("sync_config.json")
REPORT = ROOT / "LAPORAN_SINKRON_TARIF.md"
BASE = "https://fiskal.kemenkeu.go.id"
PAGE = BASE + "/informasi-publik/kmk-tarif-bunga?date={}"
UA = "LancarPajak-TarifSync/1.0 (+https://github.com/wafaabbs/lancarpajak.com)"
INPUT_BY = "sync-fiskal-kemenkeu"
AUTO = "TERVERIFIKASI_OTOMATIS"
BULAN = {"januari": 1, "februari": 2, "maret": 3, "april": 4, "mei": 5, "juni": 6, "juli": 7, "agustus": 8,
         "september": 9, "oktober": 10, "november": 11, "desember": 12}
# Pemetaan baris tabel -> kelompok tarif, berdasarkan teks pasal (urutan cek penting: 13(3b) sebelum 13(2)).
GROUP_RULES = [
    ("RG-KUP-ACUAN-20", r"Pasal 13 ayat \(3b\)"),
    ("RG-KUP-ACUAN-15", r"Pasal 13 ayat \(2\)"),
    ("RG-KUP-ACUAN-10", r"Pasal 8 ayat \(5\)"),
    ("RG-KUP-ACUAN-05", r"Pasal 8 ayat \(2\)"),
    ("RG-KUP-ACUAN-00", r"Pasal 19 ayat \(1\)"),
    ("RG-KUP-IMBALAN", r"Pasal 11 ayat \(3\)"),
]
GART = {"RG-KUP-ACUAN-00": ("19", "(1),(2),(3)"), "RG-KUP-ACUAN-05": ("8; 9; 14", "8(2),(2a); 9(2a),(2b); 14(3)"),
        "RG-KUP-ACUAN-10": ("8", "(5)"), "RG-KUP-ACUAN-15": ("13", "(2),(2a)"), "RG-KUP-ACUAN-20": ("13", "(3b)"),
        "RG-KUP-IMBALAN": ("11; 17B; 27B", "11(3); 17B(3),(4); 27B(4)")}


class FormatError(Exception):
    pass


# ------------------------------------------------------------------ ambil & urai
def fetch(date: dt.date, tries=3) -> str:
    req = urllib.request.Request(PAGE.format(date.isoformat()), headers={"User-Agent": UA})
    for i in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=45) as r:
                return r.read().decode("utf-8")
        except (urllib.error.URLError, TimeoutError):
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def parse_date_id(s: str) -> dt.date:
    m = re.fullmatch(r"(\d{1,2}) ([A-Za-z]+) (\d{4})", s.strip())
    if not m or m.group(2).lower() not in BULAN:
        raise FormatError(f"tanggal tidak dikenal: {s!r}")
    return dt.date(int(m.group(3)), BULAN[m.group(2).lower()], int(m.group(1)))


def parse(page: str):
    """Kembalikan None bila halaman tidak memuat KMK untuk tanggal itu; FormatError bila format tak terduga."""
    kmk = re.search(r"KMK Nomor\s*([^<]+?)\s*<", page)
    if not kmk:
        if "informasi-data-table" in page:
            raise FormatError("tabel ada tetapi nomor KMK tidak ditemukan")
        return None
    per = re.search(r"Tanggal berlaku:\s*([^<]+?)\s*-\s*([^<]+?)\s*<", page)
    if not per:
        raise FormatError("periode berlaku tidak ditemukan")
    start, end = parse_date_id(per.group(1)), parse_date_id(per.group(2))
    pdf = re.search(r'href="([^"]+\.pdf)"', page)
    rates = {}
    for table in re.findall(r"<table[^>]*informasi-data-table.*?</table>", page, flags=re.S):
        for tr in re.findall(r"<tr.*?</tr>", table, flags=re.S):
            cells = [text(c) for c in re.findall(r"<t[dh][^>]*>.*?</t[dh]>", tr, flags=re.S)]
            vals = [c for c in cells if re.match(r"^\d+,\d+\s*%", c)]
            if not vals:
                continue
            label = next((c for c in cells if c.startswith("Pasal")), "")
            gid = next((g for g, rx in GROUP_RULES if re.search(rx, label, flags=re.I)), None)
            if gid is None:
                raise FormatError(f"baris pasal tidak dikenal: {label!r}")
            v = float(re.match(r"^(\d+,\d+)", vals[0]).group(1).replace(",", "."))
            if not 0 < v < 10:
                raise FormatError(f"tarif di luar wajar: {v}")
            if gid in rates and rates[gid] != v:
                raise FormatError(f"kelompok {gid} muncul dua kali dengan nilai berbeda")
            rates[gid] = v
    for need in ("RG-KUP-ACUAN-00", "RG-KUP-ACUAN-05", "RG-KUP-ACUAN-15"):
        if need not in rates:
            raise FormatError(f"kelompok wajib {need} tidak ditemukan di tabel")
    return dict(nomor=kmk.group(1).strip(), start=start, end=end,
                pdf=(BASE + pdf.group(1) if pdf and pdf.group(1).startswith("/") else (pdf.group(1) if pdf else None)), rates=rates)


# ------------------------------------------------------------------ database
def load(name):
    return json.loads((JSON_DIR / name).read_text(encoding="utf-8"))


def save(name, doc):
    doc["record_count"] = len(doc["records"])
    doc["last_reviewed"] = dt.date.today().isoformat()
    (JSON_DIR / name).write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def reg_id_for(nomor: str) -> str:
    return "REG-KMK-" + re.sub(r"[^A-Z0-9]+", "-", nomor.upper()).strip("-")


def month_starts(first: dt.date, last: dt.date):
    d = first.replace(day=1)
    while d <= last:
        yield d
        d = (d.replace(day=28) + dt.timedelta(days=4)).replace(day=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--from", dest="frm", help="bulan awal YYYY-MM (default dari sync_config.json)")
    args = ap.parse_args()
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    first = dt.date.fromisoformat((args.frm or cfg["first_month"]) + "-01")
    today = dt.date.today()
    last = (today.replace(day=28) + dt.timedelta(days=4)).replace(day=1)  # bulan depan (KMK terbit menjelang awal bulan)
    acked = {c["period_start"]: c for c in cfg.get("acknowledged_conflicts", [])}
    skip_missing = set(cfg.get("known_unavailable_months", []))

    rates_doc, refs_doc, log_doc = load("dynamic_interest_rates.json"), load("legal_references.json"), load("changelog.json")
    rates, refs = rates_doc["records"], refs_doc["records"]
    active = [r for r in rates if r.get("is_active") and r["rate_type"] == "KMK_BULANAN"]
    reg_ids = {r["reg_id"] for r in refs}
    added, conflicts, new_conflicts, unavailable, consistent = [], [], [], [], []

    for m in month_starts(first, last):
        tag = m.strftime("%Y-%m")
        page = fetch(m)
        time.sleep(1)  # sopan terhadap server
        p = parse(page)
        if p is None:
            if tag not in skip_missing and m <= today:
                unavailable.append(tag)
            continue
        if not (p["start"] <= m <= p["end"]):
            raise FormatError(f"{tag}: periode halaman {p['start']}..{p['end']} tidak memuat tanggal yang diminta")
        overlap = [r for r in active if dt.date.fromisoformat(r["tanggal_mulai_berlaku"]) <= p["end"]
                   and dt.date.fromisoformat(r["tanggal_akhir_berlaku"]) >= p["start"]]
        if overlap:
            diffs = []
            for gid, v in p["rates"].items():
                for r in (x for x in overlap if x["rate_group_id"] == gid):
                    if abs(r["tarif_per_bulan"] - v) > 1e-9:
                        diffs.append(f"{gid}: situs {v} vs database {r['tarif_per_bulan']} ({r['rate_id']})")
            covered = {(r["tanggal_mulai_berlaku"], r["tanggal_akhir_berlaku"]) for r in overlap}
            same_period = covered == {(p["start"].isoformat(), p["end"].isoformat())}
            if diffs or not same_period:
                c = dict(period_start=p["start"].isoformat(), nomor=p["nomor"], diffs=diffs,
                         periode_berbeda=not same_period, rate_ids=sorted(r["rate_id"] for r in overlap))
                conflicts.append(c)
                if c["period_start"] not in acked:
                    new_conflicts.append(c)
            else:
                consistent.append(tag)
            continue
        # ---- bulan baru: tambahkan
        rid_reg = reg_id_for(p["nomor"])
        if rid_reg not in reg_ids:
            refs.append(dict(
                reg_id=rid_reg, jenis="KMK", nomor=p["nomor"], tahun=p["nomor"].split("/")[-1] if "/" in p["nomor"] else str(p["start"].year),
                judul=f"Tarif Bunga sebagai Dasar Penghitungan Sanksi Administratif Berupa Bunga dan Pemberian Imbalan Bunga, periode {p['start']:%d-%m-%Y} s.d. {p['end']:%d-%m-%Y}",
                tanggal_penetapan=None, tanggal_pengundangan=None, tanggal_mulai_berlaku=p["start"].isoformat(),
                tanggal_berakhir=p["end"].isoformat(), status="BERLAKU", mengubah=[], diganti_oleh=None,
                url_resmi=p["pdf"] or PAGE.format(p["start"].isoformat()), url_alternatif=PAGE.format(p["start"].isoformat()),
                verification_status=AUTO, catatan="Ditambahkan otomatis dari situs BKF Kemenkeu. Nomor ditulis sesuai situs; format pada naskah bisa berbeda (cek PDF).",
                last_reviewed=today.isoformat()))
            reg_ids.add(rid_reg)
        for gid, v in p["rates"].items():
            pa, ay = GART[gid]
            rec = dict(rate_id=f"RATE-{p['start']:%Y-%m}-{gid.replace('RG-KUP-', '')}", rate_group_id=gid, jenis_pajak="Pajak pusat (KUP)",
                region_code="ID", rate_type="KMK_BULANAN", dasar_hukum="UU KUP (UU 6/1983 s.t.d.t.d UU 7/2021 & UU 6/2023)", pasal=pa, ayat=ay,
                tarif_per_bulan=v, tanggal_mulai_berlaku=p["start"].isoformat(), tanggal_akhir_berlaku=p["end"].isoformat(),
                nomor_KMK=p["nomor"], tanggal_KMK=None, tanggal_publikasi=None, sumber_resmi_url=p["pdf"] or PAGE.format(p["start"].isoformat()),
                reg_id=rid_reg, tanggal_input=today.isoformat(), input_by=INPUT_BY, status_verifikasi=AUTO, record_version=1,
                supersedes_rate_id=None, is_active=True, catatan="Sinkron otomatis dari " + PAGE.format(p["start"].isoformat()))
            rates.append(rec)
            active.append(rec)
        added.append(f"{tag} ({p['nomor']})")

    rates.sort(key=lambda r: (r["tanggal_mulai_berlaku"], r["rate_group_id"]))
    lines = ["# Laporan Sinkron Tarif Bunga KMK", "",
             f"Dijalankan: {dt.datetime.now(dt.timezone.utc):%Y-%m-%d %H:%M} UTC · rentang {first:%Y-%m} s.d. {last:%Y-%m} · sumber {BASE}/informasi-publik/kmk-tarif-bunga", "",
             f"- Ditambahkan: {len(added)} bulan" + (": " + ", ".join(added) if added else ""),
             f"- Sudah ada & cocok dengan situs: {len(consistent)} bulan",
             f"- Konflik (tidak ditimpa): {len(conflicts)} — baru/belum dikaji: {len(new_conflicts)}",
             f"- Tidak tersedia di situs (bulan lalu/berjalan): {', '.join(unavailable) or '-'}", ""]
    if conflicts:
        lines += ["## Konflik", "", "| Periode | KMK di situs | Status kajian | Rincian |", "|---|---|---|---|"]
        for c in conflicts:
            note = acked.get(c["period_start"], {}).get("resolution", "**BELUM DIKAJI**")
            det = ("periode di database dipecah berbeda; " if c["periode_berbeda"] else "") + ("; ".join(c["diffs"]) or "nilai sama")
            lines.append(f"| {c['period_start']} | {c['nomor']} | {note} | {det} |")
    report = "\n".join(lines) + "\n"
    print(report)
    if args.dry_run:
        print("(dry-run: tidak ada yang ditulis)")
        return 2 if new_conflicts else 0

    if added:
        log_doc["records"].append(dict(change_id=f"CHG-{len(log_doc['records']) + 1:04d}", version=None, date=today.isoformat(),
            author=INPUT_BY, change_type="SINKRON_TARIF", description="Tarif bunga KMK ditambahkan otomatis: " + ", ".join(added), affected=["TARIF_BUNGA", "REFERENSI_HUKUM"]))
        save("dynamic_interest_rates.json", rates_doc)
        save("legal_references.json", refs_doc)
        save("changelog.json", log_doc)
    REPORT.write_text(report, encoding="utf-8", newline="\n")
    build = subprocess.run([sys.executable, str(Path(__file__).with_name("build_database.py"))])
    if build.returncode != 0:
        print("VALIDASI GAGAL setelah sinkron.", file=sys.stderr)
        return 1
    return 2 if new_conflicts else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except FormatError as e:
        print(f"FORMAT HALAMAN BERUBAH / TIDAK TERDUGA: {e}. Tidak ada yang ditulis.", file=sys.stderr)
        sys.exit(1)
