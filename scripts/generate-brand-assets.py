"""Buat aset merek LancarPajak dari logo master di ../asset/logos/hd-vector (folder induk repo).
Palet: Navy #172440 • Amber #FFB020 • Linen #F3E8CE / Ivory #FAF8F2  ("Lancar" navy, "Pajak" amber).

Menghasilkan (assets/images/...):
  logo/lancarpajak-logo.svg          logo warna untuk latar terang  (master: LancarPajak_Logo_Color)
  logo/lancarpajak-logo-white.svg    logo untuk latar navy: "Lancar" putih, "Pajak" amber  (master: LancarPajak_Logo_OnDark)
  logo/lancarpajak-mark.svg          ikon huruf L di kotak ivory (halaman Tentang, di atas panel navy)
  logo/favicon.svg, favicon.ico, favicon-512.png, apple-touch-icon.png   ikon huruf L: kotak navy, L ivory, kaki amber
  logo/og-image.png (1200x630 @2x), thumbnail-placeholder.png (800x450)

Logo master sendiri dibuat oleh ../asset/logos/build-logos.py.
Butuh Python 3 + Pillow dan Google Chrome. Jalankan dari mana saja:
  python scripts/generate-brand-assets.py [folder logo master]
"""
import re, sys, subprocess, pathlib, tempfile
from PIL import Image

SITE = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else SITE.parent / "asset/logos/hd-vector"
WORK = pathlib.Path(tempfile.mkdtemp(prefix="lp-brand-"))   # halaman HTML & tangkapan layar sementara
OUT = SITE / "assets/images/logo"
FONT = (SITE / "assets/fonts/plus-jakarta-sans-latin.woff2").as_uri()
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

NAVY, NAVY_LIGHT, AMBER, LINEN, IVORY, SLATE = "#172440", "#2B3A5A", "#FFB020", "#F3E8CE", "#FAF8F2", "#6B7A90"


def slim(svg: str) -> str:
    """Bulatkan angka path ke 1 desimal (logo 5066 unit lebar: selisih 0,05 unit tak terlihat)."""
    svg = re.sub(r"-?\d+\.\d+", lambda m: f"{float(m.group()):.1f}".rstrip("0").rstrip("."), svg)
    head, rest = svg.split(">", 1)                               # hanya tag <svg>: ukuran diatur CSS/<img>
    svg = re.sub(r'\s(width|height)="\d+"', "", head) + ">" + rest
    return svg


def master(name):
    return (SRC / f"{name}.svg").read_text(encoding="utf-8")


(OUT / "lancarpajak-logo.svg").write_text(slim(master("LancarPajak_Logo_Color")), encoding="utf-8")
(OUT / "lancarpajak-logo-white.svg").write_text(slim(master("LancarPajak_Logo_OnDark")), encoding="utf-8")

# ---------------------------------------------------------------- ikon huruf L
icon = master("LancarPajak_Mark_L_Icon")                            # kotak navy, sudut 22%
(OUT / "favicon.svg").write_text(slim(icon), encoding="utf-8")       # ikon tab: terbaca di 16px
(WORK / "touch.svg").write_text(re.sub(r'rx="\d+"', 'rx="0"', icon), encoding="utf-8")  # iOS membulatkan sudut sendiri
emblem = re.sub(r'(<rect [^>]*fill=")[^"]+"', rf'\g<1>{IVORY}"', icon)   # Tentang: kotak ivory di panel navy
emblem = re.sub(r'(<path [^>]*fill=")#FAF8F2"', rf'\g<1>{NAVY}"', emblem)  # badan L navy, kaki tetap amber
(OUT / "lancarpajak-mark.svg").write_text(slim(emblem), encoding="utf-8")


def shot(name, html, w, h, scale=1, transparent=False):
    page = WORK / f"{name}.html"
    page.write_text(html, encoding="utf-8")
    png = WORK / f"{name}.png"
    args = [CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
            f"--force-device-scale-factor={scale}", f"--window-size={w},{h}", "--virtual-time-budget=4000",
            f"--screenshot={png}", page.as_uri()]
    if transparent:
        args.insert(1, "--default-background-color=00000000")
    subprocess.run(args, check=True, capture_output=True)
    return Image.open(png).convert("RGBA")


BASE = f"""<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:J;src:url("{FONT}") format("woff2");font-weight:200 800}}
html,body{{margin:0;width:100%;height:100%;overflow:hidden}} body{{font-family:J,sans-serif}}</style>"""


def icon_png(svg_path, size, name, transparent=True):
    # Chrome headless punya lebar jendela minimum (~500px): selalu render 512 lalu perkecil
    img = shot(name, BASE + f'<img src="{svg_path.as_uri()}" style="display:block;width:512px;height:512px">',
               512, 512, transparent=transparent).crop((0, 0, 512, 512))
    return img.resize((size, size), Image.LANCZOS)


icon_png(OUT / "favicon.svg", 512, "fav512").save(OUT / "favicon-512.png", optimize=True)
icon_png(WORK / "touch.svg", 180, "touch", transparent=False).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
big = icon_png(OUT / "favicon.svg", 256, "fav256")
big.save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])

# ---------------------------------------------------------------- og-image 1200x630 (@2x)
logo_uri = (OUT / "lancarpajak-logo.svg").as_uri()
og = BASE + f"""<style>
body{{background:{IVORY};display:grid;place-items:center;position:relative}}
.c{{text-align:center}} img{{width:760px;display:block;margin:0 auto}}
p{{margin:44px 0 0;font-size:34px;font-weight:600;letter-spacing:.06em;color:{NAVY}}}
p span{{color:{AMBER};margin:0 .55em}}
.bar{{position:absolute;left:0;right:0;bottom:0;height:18px;background:linear-gradient(90deg,{NAVY_LIGHT},{NAVY})}}
.bar:after{{content:"";position:absolute;right:0;top:0;bottom:0;width:22%;background:{AMBER}}}
</style><div class=c><img src="{logo_uri}" alt=""><p>Akuntansi<span>·</span>Perpajakan<span>·</span>Keuangan</p></div><div class=bar></div>"""
shot("og", og, 1200, 630, scale=2).convert("RGB").save(OUT / "og-image.png", optimize=True)

# ---------------------------------------------------------------- placeholder thumbnail 800x450
white_uri = (OUT / "lancarpajak-logo-white.svg").as_uri()
ph = BASE + f"""<style>
body{{background:{NAVY};display:grid;place-items:center;box-sizing:border-box;border:1px solid #22304f}}
.c{{text-align:center}} svg{{display:block;margin:0 auto 34px;color:#3a4a6b}}
img{{width:200px;opacity:.55;display:block;margin:0 auto}}
p{{margin:14px 0 0;font-size:15px;color:#8b97ab;letter-spacing:.02em}}
</style><div class=c>
<svg width="120" height="90" viewBox="0 0 120 90" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"><rect x="2" y="2" width="116" height="86" rx="8"/><circle cx="32" cy="27" r="9"/><path d="M2 70l32-25 25 18 27-27 32 32"/></svg>
<img src="{white_uri}" alt=""><p>Thumbnail belum tersedia</p></div>"""
shot("ph", ph, 800, 450).convert("RGB").save(SITE / "assets/images/thumbnail-placeholder.png", optimize=True)

for f in sorted(OUT.iterdir()):
    print(f"{f.stat().st_size:>8}  {f.name}")
