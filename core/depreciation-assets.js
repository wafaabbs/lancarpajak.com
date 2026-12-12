// Daftar jenis harta berwujud bukan bangunan menurut LAMPIRAN PMK 72/2023 (fungsi murni, diuji di tests/unit).
// Sumber: Lampiran PMK 72/2023 huruf A–D (salinan JDIH Kemenkeu). Teks `text` mengikuti bunyi lampiran;
// `items` adalah nama harta yang disebut di lampiran; `alias` hanya kata kunci pencarian sehari-hari
// (mis. "hp" untuk telepon seluler) dan TIDAK menambah jenis harta baru.
// Ketentuan penting (Pasal 4 PMK 72/2023):
// - ayat (1): harta yang tidak tercantum dalam lampiran memakai masa manfaat KELOMPOK 3 (16 tahun);
// - ayat (2): Wajib Pajak dapat meminta penetapan Dirjen Pajak bila masa manfaatnya sesuai kelompok 1, 2, atau 4.
// Kapal & perahu layar digolongkan menurut beratnya (DWT), lihat kelompokKapal().

export const SUMBER = {
  nama: "Lampiran PMK 72/2023",
  url: "https://jdih.kemenkeu.go.id/dok/pmk-72-tahun-2023/overview",
};

export const USAHA = [
  { id: "umum", label: "Semua jenis usaha" },
  { id: "tani", label: "Pertanian, perkebunan, kehutanan, peternakan, perikanan" },
  { id: "makan", label: "Industri makanan dan minuman" },
  { id: "tembakau", label: "Industri pengolahan tembakau" },
  { id: "mesin", label: "Industri mesin" },
  { id: "kayu", label: "Perkayuan, kehutanan" },
  { id: "tambang", label: "Pertambangan selain minyak dan gas" },
  { id: "tekstil", label: "Permintalan, pertenunan, dan pencelupan" },
  { id: "kimia", label: "Industri kimia" },
  { id: "konstruksi", label: "Konstruksi" },
  { id: "transport", label: "Transportasi dan pergudangan" },
  { id: "telko", label: "Telekomunikasi" },
  { id: "seluler", label: "Jasa telekomunikasi seluler" },
  { id: "semikon", label: "Industri semikonduktor" },
  { id: "tambat", label: "Jasa persewaan peralatan tambat air dalam" },
];

const KAPAL = "kapal", PERAHU = "perahu";

// [ref, kelompok, usaha, teks lampiran, nama-nama harta ("Nama|alias khusus"), alias seluruh baris, opsi]
const RAW = [
  // ---------- A. KELOMPOK 1
  ["A.1.a", "1", "umum", "Mebel dan peralatan dari kayu atau rotan (meja, bangku, kursi, lemari, dan sejenisnya) yang bukan bagian dari bangunan",
    ["Meja kayu", "Kursi kayu", "Lemari kayu|rak etalase kayu", "Bangku kayu", "Mebel rotan"], ""],
  ["A.1.b", "1", "umum", "Mesin kantor seperti mesin tik, mesin hitung, duplikator, mesin fotokopi, mesin akunting/pembukuan, laptop, komputer, printer, scanner, dan sejenisnya termasuk peranti elektronik lainnya",
    ["Laptop|notebook macbook", "Komputer|pc desktop server monitor tablet", "Printer", "Scanner", "Mesin fotokopi", "Mesin tik", "Mesin hitung|kalkulator mesin kasir", "Duplikator", "Mesin akunting/pembukuan"], ""],
  ["A.1.c", "1", "umum", "Perlengkapan lainnya seperti amplifier, tape/cassette, video recorder, televisi, dan sejenisnya termasuk peranti elektronik lainnya",
    ["Televisi|tv", "Amplifier|speaker sound system", "Tape/cassette", "Video recorder"], "proyektor"],
  ["A.1.d", "1", "umum", "Sepeda motor, sepeda, dan becak", ["Sepeda motor|skuter roda dua", "Sepeda", "Becak"], ""],
  ["A.1.e", "1", "umum", "Alat perlengkapan khusus (tools) bagi industri/jasa yang bersangkutan", ["Alat perlengkapan khusus (tools)|perkakas"], ""],
  ["A.1.f", "1", "umum", "Alat dapur untuk memasak makanan dan minuman", ["Alat dapur untuk memasak|kompor oven panci wajan peralatan masak dapur restoran"], ""],
  ["A.1.g", "1", "umum", "Dies, jigs, dan cetakan (mould)", ["Dies", "Jigs", "Cetakan (mould)"], "molding cetak"],
  ["A.1.h", "1", "umum", "Alat-alat komunikasi seperti pesawat telepon, faksimile, telepon seluler, dan sejenisnya",
    ["Telepon seluler|hp handphone ponsel smartphone iphone", "Pesawat telepon", "Faksimile|fax"], ""],
  ["A.2", "1", "tani", "Alat yang digerakkan bukan dengan mesin seperti cangkul, garu, dan lain-lain", ["Cangkul", "Garu"], "alat tani manual"],
  ["A.3", "1", "makan", "Mesin ringan yang dapat dipindah-pindahkan seperti huler, pemecah kulit, penyosoh, pengering, pallet, dan sejenisnya",
    ["Huler", "Mesin pemecah kulit", "Mesin penyosoh", "Mesin pengering", "Pallet"], "mesin ringan portabel"],
  ["A.4", "1", "transport", "Mobil taksi, bus, dan truk yang digunakan sebagai angkutan umum",
    ["Mobil taksi", "Bus angkutan umum", "Truk angkutan umum"], "angkot taxi travel kendaraan umum"],
  ["A.5", "1", "semikon", "Flash memory tester, writer machine, bipolar test system, elimination (PE8-1), dan pose checker",
    ["Flash memory tester", "Writer machine", "Bipolar test system", "Elimination (PE8-1)", "Pose checker"], ""],
  ["A.6", "1", "tambat", "Anchor, anchor chains, polyester rope, steel buoys, steel wire ropes, dan mooring accessories",
    ["Anchor", "Anchor chains", "Polyester rope", "Steel buoys", "Steel wire ropes", "Mooring accessories"], "jangkar rantai tali"],
  ["A.7", "1", "seluler", "Base Station Controller", ["Base Station Controller"], "bsc"],

  // ---------- B. KELOMPOK 2
  ["B.1.a", "2", "umum", "Mebel dan peralatan dari logam (meja, bangku, kursi, lemari, dan sejenisnya) yang bukan bagian dari bangunan; alat pengatur udara seperti AC, kipas angin, dan sejenisnya",
    ["Meja logam", "Kursi logam", "Lemari besi|brankas filing cabinet rak besi", "AC (pendingin ruangan)|air conditioner", "Kipas angin"], ""],
  ["B.1.b", "2", "umum", "Mobil, bus, truk, speed boat, dan sejenisnya", ["Mobil|kendaraan roda empat minibus van", "Bus", "Truk|pickup pick up mobil box", "Speed boat"], ""],
  ["B.1.c", "2", "umum", "Container dan sejenisnya", ["Container"], "kontainer peti kemas"],
  ["B.2.a", "2", "tani", "Mesin pertanian/perkebunan seperti traktor dan mesin bajak, penggaruk, penanaman, penebar benih, dan sejenisnya",
    ["Traktor", "Mesin bajak", "Mesin penggaruk", "Mesin penanam", "Mesin penebar benih"], "alsintan"],
  ["B.2.b", "2", "tani", "Mesin yang mengolah atau menghasilkan atau memproduksi bahan atau barang pertanian, perkebunan, peternakan, dan perikanan",
    ["Mesin pengolah hasil pertanian/perkebunan/peternakan/perikanan"], ""],
  ["B.3.a", "2", "makan", "Mesin yang mengolah produk asal binatang, unggas, dan perikanan, misalnya pabrik susu dan pengalengan ikan",
    ["Mesin pengolah susu", "Mesin pengalengan ikan"], "daging unggas"],
  ["B.3.b", "2", "makan", "Mesin yang mengolah produk nabati, misalnya mesin minyak kelapa, margarin, penggilingan kopi, kembang gula, mesin pengolah biji-bijian seperti penggilingan beras, gandum, tapioka",
    ["Mesin penggilingan kopi", "Mesin penggilingan beras", "Mesin minyak kelapa", "Mesin margarin", "Mesin kembang gula"], "selep gandum tapioka permen"],
  ["B.3.c", "2", "makan", "Mesin yang menghasilkan/memproduksi minuman dan bahan-bahan minuman segala jenis", ["Mesin produksi minuman"], ""],
  ["B.3.d", "2", "makan", "Mesin yang menghasilkan/memproduksi bahan-bahan makanan dan makanan segala jenis", ["Mesin produksi makanan"], ""],
  ["B.4", "2", "tembakau", "Mesin yang menghasilkan/memproduksi hasil olahan tembakau, seperti mesin rajang tembakau, mesin linting rokok, dan sejenisnya",
    ["Mesin rajang tembakau", "Mesin linting rokok"], ""],
  ["B.5", "2", "mesin", "Mesin yang menghasilkan/memproduksi mesin ringan (misalnya mesin jahit, pompa air)", ["Mesin pembuat mesin ringan"], "mesin jahit pompa air"],
  ["B.6.a", "2", "kayu", "Mesin dan peralatan penebangan kayu", ["Mesin penebangan kayu"], "chainsaw"],
  ["B.6.b", "2", "kayu", "Mesin yang mengolah atau menghasilkan atau memproduksi bahan atau barang kehutanan", ["Mesin pengolah hasil hutan"], ""],
  ["B.7", "2", "konstruksi", "Peralatan konstruksi yang dipergunakan, seperti truk berat, dump truck, crane, buldozer, dan sejenisnya",
    ["Truk berat", "Dump truck", "Crane", "Buldozer"], "bulldozer"],
  ["B.8.a", "2", "transport", "Truk kerja untuk pengangkutan dan bongkar muat, truk peron, truk ngangkang, dan sejenisnya",
    ["Truk kerja bongkar muat|forklift", "Truk peron", "Truk ngangkang"], ""],
  ["B.8.b", "2", "transport", "Kapal penumpang, kapal barang, kapal khusus pengangkut barang tertentu, kapal pendingin, kapal tangki, kapal penangkap ikan, dan sejenisnya, berat sampai dengan 100 DWT",
    ["Kapal penumpang", "Kapal barang", "Kapal tangki", "Kapal pendingin", "Kapal penangkap ikan"], "kapal ikan tongkang", { dwt: KAPAL }],
  ["B.8.c", "2", "transport", "Kapal yang dibuat khusus untuk menghela atau mendorong kapal, kapal suar, kapal pemadam kebakaran, kapal keruk, keran terapung, dan sejenisnya, berat sampai dengan 100 DWT",
    ["Kapal tunda (penghela/pendorong)|tugboat tug boat", "Kapal suar", "Kapal pemadam kebakaran", "Kapal keruk", "Keran terapung"], "", { dwt: KAPAL }],
  ["B.8.d", "2", "transport", "Perahu layar pakai atau tanpa motor, berat sampai dengan 250 DWT", ["Perahu layar"], "perahu motor", { dwt: PERAHU }],
  ["B.8.e", "2", "transport", "Kapal balon", ["Kapal balon"], ""],
  ["B.9.a", "2", "telko", "Perangkat pesawat telepon", ["Perangkat pesawat telepon"], "pabx sentral telepon"],
  ["B.9.b", "2", "telko", "Pesawat telegraf termasuk pesawat pengiriman dan penerimaan radio telegraf dan radio telepon", ["Pesawat telegraf", "Radio telegraf", "Radio telepon"], ""],
  ["B.10", "2", "semikon", "Auto Frame Loader, Automatic Logic Handler, Baking Oven, Ball Shear Tester, Bipolar Test Handler, Cleaning Machine, Coating Machine, Curing Oven, Cutting Press, Dambar Cut Machine, Dicer, Die Bonder, Die Shear Test, Dynamic Burn-in System Oven, Dynamic Test Handler, Eliminator (PGE-01), Full Automatic Handler, Full Automatic Mark, Hand Maker, Individual Mark, Jet Remover Machine, Laser Marker (FUM A-01), Logic Test System, Marker (Mark), Memory Test System, Molding, Mounter, MPS Automatic, MPS Manual, O/S Tester Manual, Pass Oven, Pose Checker, Re-form Machine, SMD Stocker, Taping Machine, Tiebar Cut Press, Trimming/Forming Machine, Wire Bonder, Wire Pull Tester",
    ["Auto Frame Loader", "Automatic Logic Handler", "Baking Oven", "Ball Shear Tester", "Bipolar Test Handler", "Cleaning Machine", "Coating Machine", "Curing Oven", "Cutting Press", "Dambar Cut Machine", "Dicer", "Die Bonder", "Die Shear Test", "Dynamic Burn-in System Oven", "Dynamic Test Handler", "Eliminator (PGE-01)", "Full Automatic Handler", "Full Automatic Mark", "Hand Maker", "Individual Mark", "Jet Remover Machine", "Laser Marker (FUM A-01)", "Logic Test System", "Marker (Mark)", "Memory Test System", "Molding", "Mounter", "MPS Automatic", "MPS Manual", "O/S Tester Manual", "Pass Oven", "Re-form Machine", "SMD Stocker", "Taping Machine", "Tiebar Cut Press", "Trimming/Forming Machine", "Wire Bonder", "Wire Pull Tester"], ""],
  ["B.11", "2", "tambat", "Spooling Machines, Metocean Data Collector", ["Spooling machines", "Metocean data collector"], ""],
  ["B.12", "2", "seluler", "Mobile Switching Center, Home Location Register, Visitor Location Register, Authentication Center, Equipment Identity Register, Intelligent Network Service Control Point, Intelligent Network Service Management Point, Radio Base Station, Transceiver Unit, Terminal SDH/Mini Link, Antena",
    ["Mobile Switching Center", "Home Location Register", "Visitor Location Register", "Authentication Center", "Equipment Identity Register", "Intelligent Network Service Control Point", "Intelligent Network Service Management Point", "Radio Base Station", "Transceiver Unit", "Terminal SDH/Mini Link", "Antena"], "bts msc hlr vlr menara"],

  // ---------- C. KELOMPOK 3
  ["C.1", "3", "tambang", "Mesin-mesin yang dipakai dalam bidang pertambangan, termasuk mesin-mesin yang mengolah produk pelikan", ["Mesin pertambangan", "Mesin pengolah produk pelikan"], "tambang batu bara nikel"],
  ["C.2.a", "3", "tekstil", "Mesin yang mengolah/menghasilkan produk-produk tekstil (misalnya kain katun, sutra, serat buatan, wol, linen, rami, permadani, kain bulu, tule)", ["Mesin tekstil", "Mesin tenun", "Mesin pintal"], "garmen kain"],
  ["C.2.b", "3", "tekstil", "Mesin untuk preparation, bleaching, dyeing, printing, finishing, texturing, packaging, dan sejenisnya", ["Mesin pencelupan (dyeing)", "Mesin printing tekstil", "Mesin finishing tekstil"], "bleaching"],
  ["C.3.a", "3", "kayu", "Mesin yang mengolah/menghasilkan produk-produk kayu, barang-barang dari jerami, rumput, dan bahan anyaman lainnya", ["Mesin pengolah kayu", "Mesin anyaman"], ""],
  ["C.3.b", "3", "kayu", "Mesin dan peralatan penggergajian kayu", ["Mesin penggergajian kayu"], "sawmill"],
  ["C.4.a", "3", "kimia", "Mesin peralatan yang mengolah/menghasilkan produk industri kimia dan yang berhubungan (bahan kimia, farmasi, pupuk, obat celup, cat, pernis, kosmetik, sabun, detergen, perekat, bahan peledak, barang fotografi, dsb.)",
    ["Mesin industri kimia", "Mesin farmasi", "Mesin pupuk", "Mesin cat", "Mesin sabun/detergen", "Mesin kosmetik"], "obat"],
  ["C.4.b", "3", "kimia", "Mesin yang mengolah/menghasilkan produk industri lainnya (misalnya damar tiruan, bahan plastik, ester dan eter dari selulosa, karet sintetis, karet tiruan, kulit samak, jangat, dan kulit mentah)",
    ["Mesin plastik", "Mesin karet sintetis", "Mesin penyamakan kulit"], ""],
  ["C.5", "3", "mesin", "Mesin yang menghasilkan/memproduksi mesin menengah dan berat (misalnya mesin mobil, mesin kapal)", ["Mesin pembuat mesin menengah/berat"], "mesin mobil mesin kapal"],
  ["C.6.a", "3", "transport", "Kapal penumpang, kapal barang, kapal khusus, kapal pendingin, kapal tangki, kapal penangkap ikan, dan sejenisnya, berat di atas 100 DWT sampai dengan 1.000 DWT",
    ["Kapal penumpang", "Kapal barang", "Kapal tangki", "Kapal pendingin", "Kapal penangkap ikan"], "", { dwt: KAPAL }],
  ["C.6.b", "3", "transport", "Kapal penghela/pendorong, kapal suar, kapal pemadam kebakaran, kapal keruk, keran terapung, dan sejenisnya, berat di atas 100 DWT sampai dengan 1.000 DWT",
    ["Kapal tunda (penghela/pendorong)", "Kapal suar", "Kapal pemadam kebakaran", "Kapal keruk", "Keran terapung"], "", { dwt: KAPAL }],
  ["C.6.c", "3", "transport", "Dok terapung (lampiran juga mencantumkan \"dok-dok terapung\" di kelompok 4 huruf D.2.g)", ["Dok terapung"], "galangan", { ambigu: true }],
  ["C.6.d", "3", "transport", "Perahu layar pakai atau tanpa motor, berat di atas 250 DWT", ["Perahu layar"], "", { dwt: PERAHU }],
  ["C.6.e", "3", "transport", "Pesawat terbang dan helikopter segala jenis", ["Pesawat terbang", "Helikopter"], "pesawat udara"],
  ["C.7", "3", "telko", "Perangkat radio navigasi, radar, dan kendali jarak jauh", ["Radio navigasi", "Radar", "Kendali jarak jauh"], ""],

  // ---------- D. KELOMPOK 4
  ["D.1", "4", "konstruksi", "Mesin berat untuk konstruksi", ["Mesin berat konstruksi"], "alat berat"],
  ["D.2.a", "4", "transport", "Lokomotif uap dan tender atas rel", ["Lokomotif uap"], "kereta api"],
  ["D.2.b", "4", "transport", "Lokomotif listrik atas rel, dijalankan dengan baterai atau tenaga listrik dari sumber luar", ["Lokomotif listrik"], "kereta api"],
  ["D.2.c", "4", "transport", "Lokomotif atas rel lainnya", ["Lokomotif lainnya"], "kereta api"],
  ["D.2.d", "4", "transport", "Kereta, gerbong penumpang dan barang, termasuk kontainer khusus dibuat untuk ditarik dengan satu atau beberapa alat pengangkutan",
    ["Kereta", "Gerbong penumpang", "Gerbong barang"], "kereta api"],
  ["D.2.e", "4", "transport", "Kapal penumpang, kapal barang, kapal khusus, kapal pendingin, kapal tangki, kapal penangkap ikan, dan sejenisnya, berat di atas 1.000 DWT",
    ["Kapal penumpang", "Kapal barang", "Kapal tangki", "Kapal pendingin", "Kapal penangkap ikan"], "", { dwt: KAPAL }],
  ["D.2.f", "4", "transport", "Kapal penghela/pendorong, kapal suar, kapal pemadam kebakaran, kapal keruk, keran terapung, dan sebagainya, berat di atas 1.000 DWT",
    ["Kapal tunda (penghela/pendorong)", "Kapal suar", "Kapal pemadam kebakaran", "Kapal keruk", "Keran terapung"], "", { dwt: KAPAL }],
  ["D.2.g", "4", "transport", "Dok-dok terapung (lampiran juga mencantumkan \"dok terapung\" di kelompok 3 huruf C.6.c)", ["Dok terapung"], "galangan", { ambigu: true }],
];

const usahaLabel = Object.fromEntries(USAHA.map((u) => [u.id, u.label]));

/** Referensi lampiran yang mudah dibaca, mis. "A.1.b" -> "Lampiran huruf A angka 1 huruf b". */
export function refText(ref) {
  const [h, n, x] = ref.split(".");
  return `Lampiran huruf ${h} angka ${n}${x ? ` huruf ${x}` : ""}`;
}

/** Kelompok lampiran (satu baris tabel lampiran). */
export const GROUPS = RAW.map(([ref, kelompok, usaha, text, items, alias, opt = {}]) => ({
  ref, kelompok, usaha, usahaLabel: usahaLabel[usaha], text, items: items.map((i) => i.split("|")[0]), rawItems: items, alias, dwt: opt.dwt || null, ambigu: !!opt.ambigu,
}));

/**
 * Daftar harta yang bisa dicari. Kapal/perahu yang muncul di beberapa kelompok (beda DWT) digabung
 * menjadi satu entri `dwt`, karena kelompoknya ditentukan berat kapal, bukan namanya.
 */
export const ASSETS = (() => {
  const out = [], seen = new Map();
  for (const g of GROUPS) {
    for (const item of g.rawItems) {
      const [name, own = ""] = item.split("|");
      const id = g.dwt ? `dwt:${g.dwt}:${name}` : `${g.ref}:${name}`;
      if (seen.has(id)) { seen.get(id).refs.push(g.ref); continue; }
      const a = { id, name, kelompok: g.dwt ? null : g.kelompok, usaha: g.usaha, usahaLabel: g.usahaLabel, ref: g.ref, refs: [g.ref], text: g.text, alias: `${own} ${g.alias}`.trim(), dwt: g.dwt, ambigu: g.ambigu };
      seen.set(id, a); out.push(a);
    }
  }
  return out;
})();

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const ORDER = new Map(ASSETS.map((a, i) => [a, i]));
const INDEX = ASSETS.map((a) => ({ a, name: norm(a.name), alias: norm(a.alias), text: norm(`${a.text} ${a.usahaLabel}`) }));

/**
 * Cari harta berdasarkan nama/kata kunci. Tiap kata pencarian harus cocok dengan awal sebuah kata di nama,
 * alias, teks lampiran, atau bidang usaha. Bila ada yang cocok lewat nama/alias, hasil yang hanya cocok
 * lewat teks lampiran dibuang (agar "laptop" tidak ikut menampilkan printer, scanner, dst.).
 */
export function searchAssets(query, limit = 8) {
  const q = norm(query);
  if (q.length < 2) return [];
  const words = q.split(" ");
  const has = (toks, w) => toks.some((t) => t.startsWith(w));
  const scored = [];
  for (const row of INDEX) {
    const name = row.name.split(" "), alias = row.alias.split(" "), text = row.text.split(" ");
    if (!words.every((w) => has(name, w) || has(alias, w) || has(text, w))) continue;
    const direct = words.some((w) => has(name, w) || has(alias, w));
    let score = direct ? 10 : 0;
    if (row.name.startsWith(q)) score += 100;
    else if (row.name.includes(q)) score += 60;
    score += words.filter((w) => has(name, w)).length * 20;
    score += words.filter((w) => has(alias, w)).length * 15;
    if (row.a.usaha === "umum") score += 5;            // berlaku untuk semua usaha: paling umum dicari
    const byName = words.some((w) => has(name, w));
    scored.push([score, row.a, direct, byName]);
  }
  const anyDirect = scored.some((x) => x[2]);
  const refs = new Set();   // cocok hanya lewat alias/teks: cukup satu entri per baris lampiran
  return scored.filter((x) => !anyDirect || x[2])
    .sort((x, y) => y[0] - x[0] || ORDER.get(x[1]) - ORDER.get(y[1]))
    .filter((x) => x[3] || (!refs.has(x[1].ref) && refs.add(x[1].ref)))
    .slice(0, limit).map((x) => x[1]);
}

/** Harta per bidang usaha (untuk mode "pilih dari daftar"). Bidang "umum" berlaku untuk semua usaha. */
export const assetsByUsaha = (usaha) => ASSETS.filter((a) => a.usaha === usaha);

/**
 * Kelompok kapal/perahu menurut berat (DWT) sesuai lampiran:
 * kapal: s.d. 100 DWT -> 2; > 100 s.d. 1.000 -> 3; > 1.000 -> 4.  perahu layar: s.d. 250 -> 2; > 250 -> 3.
 */
export function kelompokKapal(jenis, dwt) {
  const w = Number(dwt);
  if (!Number.isFinite(w) || w <= 0) throw new Error("Isi berat kapal (DWT) lebih dari 0.");
  if (jenis === PERAHU) return w <= 250 ? { kelompok: "2", ref: "B.8.d" } : { kelompok: "3", ref: "C.6.d" };
  if (jenis !== KAPAL) throw new Error("Jenis kapal tidak dikenal.");
  return w <= 100 ? { kelompok: "2", ref: "B.8" } : w <= 1000 ? { kelompok: "3", ref: "C.6" } : { kelompok: "4", ref: "D.2" };
}

/** Harta yang tidak tercantum di lampiran: kelompok 3 (Pasal 4 ayat (1) PMK 72/2023). */
export const TIDAK_TERCANTUM = { kelompok: "3", dasar: "Pasal 4 ayat (1) PMK 72/2023" };

/**
 * Bangunan & tanah (bukan bagian lampiran PMK 72/2023). Dasar: Pasal 11 ayat (6) UU PPh beserta penjelasannya:
 * bangunan permanen 20 tahun; bangunan tidak permanen (bersifat sementara, dari bahan tidak tahan lama
 * atau dapat dipindah-pindahkan, masa manfaat tidak lebih dari 10 tahun) 10 tahun; tanah tidak disusutkan
 * (Pasal 11 ayat (1) UU PPh), kecuali tanah yang dipakai dalam usaha tertentu dengan masa manfaat terbatas.
 */
export const BANGUNAN = [
  { id: "b:permanen", name: "Bangunan permanen", jenis: "permanen", alias: "gedung kantor ruko rumah toko gudang pabrik beton bangunan", text: "Bangunan yang tidak bersifat sementara, misalnya gedung kantor, ruko, gudang, atau pabrik dari beton/bata.", dasar: "Pasal 11 ayat (6) UU PPh" },
  { id: "b:tidakpermanen", name: "Bangunan tidak permanen", jenis: "tidakpermanen", alias: "semi permanen kayu bambu barak bedeng kios portabel bangunan", text: "Bangunan sementara dari bahan yang tidak tahan lama atau yang dapat dipindah-pindahkan, misalnya barak/asrama kayu untuk karyawan.", dasar: "Pasal 11 ayat (6) UU PPh dan penjelasannya" },
  { id: "b:tanah", name: "Tanah", jenis: null, alias: "kavling lahan sawah kebun", text: "Tanah tidak disusutkan, kecuali tanah yang dipakai dalam usaha tertentu yang masa manfaatnya terbatas.", dasar: "Pasal 11 ayat (1) UU PPh" },
];

/** Cari bangunan/tanah (dipakai halaman bersama searchAssets). */
export function searchBangunan(query) {
  const words = norm(query).split(" ").filter(Boolean);
  if (!words.length || norm(query).length < 2) return [];
  return BANGUNAN.filter((b) => {
    const toks = norm(`${b.name} ${b.alias}`).split(" ");
    return words.every((w) => toks.some((t) => t.startsWith(w)));
  });
}
