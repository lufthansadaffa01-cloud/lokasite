(() => {
  "use strict";

  const PROV_BENCHMARK_PENGELUARAN_2024 = 12276.0;
  const OPS_OVERHEAD_RATIO = 0.08;

  // Normalized 12-month seasonal multipliers (mean = 1.00) anchored to BRS BPS Jateng HBKN/holiday peaks.
  const POLA_BULANAN = [
    { bulan: "Bulan 1 (Jan)", faktor: "Pasca-libur tahun baru, ritme konsumsi normal", indeks: 0.94 },
    { bulan: "Bulan 2 (Feb)", faktor: "Persiapan jelang Ramadan, belanja keluarga stabil", indeks: 0.95 },
    { bulan: "Bulan 3 (Mar)", faktor: "Momentum Ramadan & buka puasa bersama (BRS Q1)", indeks: 1.16 },
    { bulan: "Bulan 4 (Apr)", faktor: "Puncak mudik & libur Idulfitri (BRS Q1-Q2)", indeks: 1.22 },
    { bulan: "Bulan 5 (Mei)", faktor: "Normalisasi pasca-Lebaran", indeks: 0.93 },
    { bulan: "Bulan 6 (Jun)", faktor: "Libur kenaikan kelas sekolah (BRS Q2)", indeks: 1.05 },
    { bulan: "Bulan 7 (Jul)", faktor: "Awal tahun ajaran sekolah, pengeluaran rumah tangga terbagi", indeks: 0.96 },
    { bulan: "Bulan 8 (Agu)", faktor: "Kegiatan perayaan kemerdekaan & karnaval daerah", indeks: 0.99 },
    { bulan: "Bulan 9 (Sep)", faktor: "Kedatangan mahasiswa baru & agenda MICE (BRS Q3)", indeks: 1.03 },
    { bulan: "Bulan 10 (Okt)", faktor: "Bulan kerja reguler tanpa libur panjang", indeks: 0.92 },
    { bulan: "Bulan 11 (Nov)", faktor: "Musim hujan awal, pergeseran ke pesan-antar", indeks: 0.91 },
    { bulan: "Bulan 12 (Des)", faktor: "Libur Natal, akhir tahun, dan wisata keluarga (BRS Q4)", indeks: 1.14 }
  ];

  const state = {
    wilayah: [],
    triwulanan: [],
    kodeTerpilih: "3372",
    cari: "",
    klaster: "SEMUA",
    metrikPeta: "pengeluaran_2024",
    sortKolom: "skor_kelayakan",
    sortNaik: false
  };

  const fmtInt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
  const fmtDec = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtOne = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  function formatRupiah(val) {
    const tanda = val < 0 ? "-" : "";
    return `${tanda}Rp ${fmtInt.format(Math.round(Math.abs(val)))}`;
  }

  function parseCSV(text) {
    const lines = text
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length < 2) {
      throw new Error("Berkas CSV kosong atau tidak memiliki baris data.");
    }

    const headers = lines[0].split(",").map((h) => h.trim());
    return lines.slice(1).map((line, idx) => {
      const cols = line.split(",");
      if (cols.length < headers.length) {
        throw new Error(`Baris ke-${idx + 2} memiliki jumlah kolom kurang dari header.`);
      }
      const obj = {};
      headers.forEach((h, i) => {
        obj[h] = (cols[i] ?? "").trim();
      });
      return obj;
    });
  }

  function enrichWilayah(rawRows) {
    const required = [
      "kode_bps",
      "nama_wilayah",
      "tipe_wilayah",
      "klaster_ekonomi",
      "lat",
      "lon",
      "pengeluaran_per_kapita_2023_ribu_rp",
      "pengeluaran_per_kapita_2024_ribu_rp",
      "jumlah_penduduk_2023_jiwa",
      "luas_wilayah_km2",
      "umk_2024_rp",
      "umk_2025_rp",
      "laju_pdrb_2023_persen"
    ];

    for (const col of required) {
      if (!(col in rawRows[0])) {
        throw new Error(`Kolom wajib '${col}' tidak ditemukan pada berkas CSV.`);
      }
    }

    const parsed = rawRows.map((r) => {
      const p2023 = Number(r.pengeluaran_per_kapita_2023_ribu_rp);
      const p2024 = Number(r.pengeluaran_per_kapita_2024_ribu_rp);
      const penduduk = Number(r.jumlah_penduduk_2023_jiwa);
      const luas = Number(r.luas_wilayah_km2);
      const umk2024 = Number(r.umk_2024_rp);
      const umk2025 = Number(r.umk_2025_rp);
      const pdrb = Number(r.laju_pdrb_2023_persen);
      const lat = Number(r.lat);
      const lon = Number(r.lon);

      if ([p2023, p2024, penduduk, luas, umk2024, umk2025, pdrb, lat, lon].some((n) => Number.isNaN(n)) || luas <= 0) {
        throw new Error(`Data numerik tidak sah pada wilayah ${r.nama_wilayah || "tanpa nama"}.`);
      }

      const kepadatan = penduduk / luas;
      const tumbuhPengeluaran = ((p2024 - p2023) / p2023) * 100;
      const indeksPengeluaran = (p2024 / PROV_BENCHMARK_PENGELUARAN_2024) * 100;
      const naikUmk = ((umk2025 - umk2024) / umk2024) * 100;
      const maminRaw = r.laju_pdrb_akomodasi_mamin_2023_persen;
      const lajuMamin = maminRaw && maminRaw !== "" ? Number(maminRaw) : null;

      return {
        kode_bps: r.kode_bps,
        nama_wilayah: r.nama_wilayah,
        tipe_wilayah: r.tipe_wilayah,
        klaster_ekonomi: r.klaster_ekonomi,
        lat,
        lon,
        pengeluaran_2023: p2023,
        pengeluaran_2024: p2024,
        pertumbuhan_pengeluaran: tumbuhPengeluaran,
        indeks_pengeluaran: indeksPengeluaran,
        penduduk,
        luas,
        kepadatan,
        umk_2024: umk2024,
        umk_2025: umk2025,
        kenaikan_umk: naikUmk,
        laju_pdrb: pdrb,
        laju_mamin: lajuMamin
      };
    });

    const minMax = (arr) => [Math.min(...arr), Math.max(...arr)];
    const norm = (val, min, max) => (max === min ? 0.5 : (val - min) / (max - min));

    const [minP, maxP] = minMax(parsed.map((d) => d.pengeluaran_2024));
    const [minLogK, maxLogK] = minMax(parsed.map((d) => Math.log10(d.kepadatan)));
    const [minG, maxG] = minMax(parsed.map((d) => d.laju_pdrb));
    const [minU, maxU] = minMax(parsed.map((d) => d.umk_2025));

    return parsed.map((d) => {
      const skor =
        100 *
        (0.38 * norm(d.pengeluaran_2024, minP, maxP) +
          0.24 * norm(Math.log10(d.kepadatan), minLogK, maxLogK) +
          0.20 * norm(d.laju_pdrb, minG, maxG) +
          0.18 * (1 - norm(d.umk_2025, minU, maxU)));

      return {
        ...d,
        skor_kelayakan: Number(skor.toFixed(1))
      };
    });
  }

  function estimasiPorsiHarian(item, hargaJual) {
    // Price sensitivity adjusts baseline 145 daily portions around Rp 22,000 reference ticket.
    const faktorHarga = Math.pow(22000 / Math.max(5000, hargaJual), 0.55);
    const faktorDayaBeli = Math.pow(item.pengeluaran_2024 / PROV_BENCHMARK_PENGELUARAN_2024, 1.15);
    const faktorKepadatan = 0.78 + 0.22 * Math.min(2.2, item.kepadatan / 1500.0);
    const faktorEkonomi = 1.0 + (item.laju_pdrb - 4.98) * 0.03;
    return Math.max(25, Math.round(145 * faktorHarga * faktorDayaBeli * faktorKepadatan * faktorEkonomi));
  }

  function setStatusGlobal(mode, pesan, tampilPulihkan = false) {
    const box = document.getElementById("status-global");
    const teks = document.getElementById("teks-status-global");
    const btn = document.getElementById("tombol-pulihkan-data");

    if (mode === "hidden") {
      box.hidden = true;
      return;
    }

    box.hidden = false;
    box.className = `status-banner ${mode === "error" ? "is-error" : "is-loading"}`;
    teks.textContent = pesan;
    btn.hidden = !tampilPulihkan;
  }

  function getFilteredWilayah() {
    const q = state.cari.trim().toLowerCase();
    const filtered = state.wilayah.filter((d) => {
      const cocokNama = !q || d.nama_wilayah.toLowerCase().includes(q) || d.kode_bps.includes(q);
      const cocokKlaster = state.klaster === "SEMUA" || d.klaster_ekonomi === state.klaster;
      return cocokNama && cocokKlaster;
    });

    return filtered.sort((a, b) => {
      const va = a[state.sortKolom];
      const vb = b[state.sortKolom];
      if (typeof va === "string") {
        return state.sortNaik ? va.localeCompare(vb, "id") : vb.localeCompare(va, "id");
      }
      return state.sortNaik ? va - vb : vb - va;
    });
  }

  function proyeksikanKoordinat(lon, lat) {
    // Bounding box Provinsi Jawa Tengah: lon 108.75..111.65, lat -6.45..-8.05
    const x = 60 + ((lon - 108.75) / (111.65 - 108.75)) * 700;
    const y = 45 + ((-6.45 - lat) / (-6.45 - -8.05)) * 345;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  }

  function renderPeta() {
    const grup = document.getElementById("grup-titik-peta");
    const keterangan = document.getElementById("keterangan-skala-peta");
    grup.innerHTML = "";

    if (state.wilayah.length === 0) return;

    const metrik = state.metrikPeta;
    const nilaiList = state.wilayah.map((d) => d[metrik]);
    const minV = Math.min(...nilaiList);
    const maxV = Math.max(...nilaiList);

    const labelMetrik = {
      pengeluaran_2024: "Pengeluaran per Kapita 2024 (ribu Rp/tahun)",
      kepadatan: "Kepadatan Penduduk (jiwa/km²)",
      umk_2025: "UMK Resmi 2025 (Rp/bulan)",
      laju_pdrb: "Laju Pertumbuhan PDRB 2023 (%)",
      skor_kelayakan: "Skor Kelayakan Dasar LokaSite (0-100)"
    }[metrik];

    keterangan.textContent = `Indikator aktif: ${labelMetrik}. Rentang Jawa Tengah: ${fmtDec.format(minV)} s.d. ${fmtDec.format(maxV)}.`;

    const kodeTampil = new Set(getFilteredWilayah().map((d) => d.kode_bps));

    state.wilayah.forEach((d) => {
      const { x, y } = proyeksikanKoordinat(d.lon, d.lat);
      const rasio = maxV === minV ? 0.5 : (d[metrik] - minV) / (maxV - minV);
      const radius = 5.5 + rasio * 9.5;
      const aktif = d.kode_bps === state.kodeTerpilih;
      const tersaringMasuk = kodeTampil.has(d.kode_bps);

      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("class", `map-node${aktif ? " is-selected" : ""}`);
      g.setAttribute("tabindex", tersaringMasuk ? "0" : "-1");
      g.setAttribute("role", "button");
      g.setAttribute("aria-pressed", String(aktif));
      g.setAttribute(
        "aria-label",
        `${d.nama_wilayah}: ${labelMetrik} ${fmtDec.format(d[metrik])}`
      );
      g.style.opacity = tersaringMasuk ? "1" : "0.22";

      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
      circle.setAttribute("r", String(radius.toFixed(1)));
      circle.setAttribute(
        "fill",
        aktif ? "var(--color-accent)" : rasio > 0.62 ? "var(--color-data)" : "var(--color-amber)"
      );

      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = `${d.nama_wilayah} (${d.klaster_ekonomi}) - ${fmtDec.format(d[metrik])}`;

      g.appendChild(title);
      g.appendChild(circle);

      if (aktif || d.tipe_wilayah === "Kota") {
        const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", String(x));
        label.setAttribute("y", String(y - radius - 5));
        label.setAttribute("text-anchor", "middle");
        label.setAttribute("font-size", aktif ? "11.5" : "9.5");
        label.setAttribute("font-weight", aktif ? "800" : "700");
        label.setAttribute("fill", "var(--ink-primary)");
        label.textContent = d.nama_wilayah.replace("Kabupaten ", "Kab. ");
        g.appendChild(label);
      }

      const pilih = () => {
        state.kodeTerpilih = d.kode_bps;
        renderDeskriptif();
      };

      g.addEventListener("click", pilih);
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          pilih();
        }
      });

      grup.appendChild(g);
    });
  }

  function renderInspektor() {
    const item = state.wilayah.find((d) => d.kode_bps === state.kodeTerpilih) || state.wilayah[0];
    if (!item) return;

    document.getElementById("inspektor-kode").textContent = `BPS ${item.kode_bps}`;
    document.getElementById("inspektor-nama").textContent = item.nama_wilayah;
    document.getElementById("inspektor-klaster").textContent = `${item.tipe_wilayah} | Klaster: ${item.klaster_ekonomi}`;

    const teksMamin =
      item.laju_mamin !== null
        ? `${fmtDec.format(item.laju_mamin)}% (BRS Kab/Kota)`
        : "Mengacu BRS Provinsi 11,24% (data kab/kota belum dirinci terbuka)";

    const pairs = [
      ["Pengeluaran per Kapita (2024)", `Rp ${fmtInt.format(item.pengeluaran_2024 * 1000)} / thn`],
      ["Pertumbuhan Daya Beli (2023-2024)", `${fmtDec.format(item.pertumbuhan_pengeluaran)}%`],
      ["Indeks Daya Beli thd Jateng (=100)", fmtDec.format(item.indeks_pengeluaran)],
      ["Jumlah Penduduk (2023)", `${fmtInt.format(item.penduduk)} jiwa`],
      ["Kepadatan Pasar", `${fmtOne.format(item.kepadatan)} jiwa/km²`],
      ["UMK Resmi Tahun 2025", formatRupiah(item.umk_2025)],
      ["Laju PDRB Umum (2023)", `${fmtDec.format(item.laju_pdrb)}%`],
      ["PDRB Akomodasi & Makan Minum", teksMamin],
      ["Skor Kelayakan Dasar LokaSite", `${fmtOne.format(item.skor_kelayakan)} / 100`]
    ];

    const dl = document.getElementById("inspektor-metrik");
    dl.innerHTML = pairs
      .map(
        ([k, v]) =>
          `<div class="metric-pair"><dt>${k}</dt><dd>${v}</dd></div>`
      )
      .join("");
  }

  function renderTabelDeskriptif() {
    const rows = getFilteredWilayah();
    const tbody = document.getElementById("isi-tabel-deskriptif");
    const kosong = document.getElementById("kosong-tabel");
    document.getElementById("jumlah-baris-tampil").textContent = `${rows.length} dari ${state.wilayah.length} wilayah`;

    if (rows.length === 0) {
      tbody.innerHTML = "";
      kosong.hidden = false;
      return;
    }

    kosong.hidden = true;
    tbody.innerHTML = rows
      .map((d) => {
        const aktif = d.kode_bps === state.kodeTerpilih ? " class=\"is-active-row\"" : "";
        return `<tr${aktif} data-kode="${d.kode_bps}">
          <td>${d.kode_bps}</td>
          <td>
            <button type="button" class="sort-btn pilih-baris-btn" data-kode="${d.kode_bps}" style="font-weight:700; text-align:left;">
              ${d.nama_wilayah}
            </button>
          </td>
          <td>${d.klaster_ekonomi}</td>
          <td class="num-col">${fmtInt.format(d.pengeluaran_2024)}</td>
          <td class="num-col">${fmtOne.format(d.indeks_pengeluaran)}</td>
          <td class="num-col">${fmtInt.format(d.penduduk)}</td>
          <td class="num-col">${fmtOne.format(d.kepadatan)}</td>
          <td class="num-col">${fmtInt.format(d.umk_2025)}</td>
          <td class="num-col">${fmtDec.format(d.laju_pdrb)}%</td>
          <td class="num-col"><strong>${fmtOne.format(d.skor_kelayakan)}</strong></td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".pilih-baris-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.kodeTerpilih = btn.getAttribute("data-kode");
        renderDeskriptif();
      });
    });
  }

  function renderDeskriptif() {
    renderPeta();
    renderInspektor();
    renderTabelDeskriptif();
  }

  // Exact 2-regressor OLS via deviation sums, matching FEB UNDIP Lab Sains Data methodology.
  function hitungRegresiOLS(data) {
    const n = data.length;
    const X1 = data.map((d) => d.umk_2025 / 1e6);
    const X2 = data.map((d) => d.kepadatan / 1000.0);
    const Y = data.map((d) => d.pengeluaran_2024);

    const mean = (arr) => arr.reduce((a, b) => a + b, 0) / n;
    const mX1 = mean(X1);
    const mX2 = mean(X2);
    const mY = mean(Y);

    let sx1x1 = 0;
    let sx2x2 = 0;
    let sx1x2 = 0;
    let sx1y = 0;
    let sx2y = 0;
    let syy = 0;

    for (let i = 0; i < n; i++) {
      const x1 = X1[i] - mX1;
      const x2 = X2[i] - mX2;
      const y = Y[i] - mY;
      sx1x1 += x1 * x1;
      sx2x2 += x2 * x2;
      sx1x2 += x1 * x2;
      sx1y += x1 * y;
      sx2y += x2 * y;
      syy += y * y;
    }

    const D = sx1x1 * sx2x2 - sx1x2 * sx1x2;
    const b1 = (sx1y * sx2x2 - sx2y * sx1x2) / D;
    const b2 = (sx2y * sx1x1 - sx1y * sx1x2) / D;
    const b0 = mY - b1 * mX1 - b2 * mX2;

    let sse = 0;
    for (let i = 0; i < n; i++) {
      const yhat = b0 + b1 * X1[i] + b2 * X2[i];
      const e = Y[i] - yhat;
      sse += e * e;
    }

    const df = n - 3;
    const sigma2 = sse / df;
    const r2 = 1 - sse / syy;
    const r12_2 = (sx1x2 * sx1x2) / (sx1x1 * sx2x2);

    const seB1 = Math.sqrt(sigma2 / (sx1x1 * (1 - r12_2)));
    const seB2 = Math.sqrt(sigma2 / (sx2x2 * (1 - r12_2)));
    const seB0 = Math.sqrt(
      sigma2 * (1 / n + (mX1 * mX1 * sx2x2 + mX2 * mX2 * sx1x1 - 2 * mX1 * mX2 * sx1x2) / D)
    );

    return {
      n,
      df,
      b0,
      b1,
      b2,
      seB0,
      seB1,
      seB2,
      tB0: b0 / seB0,
      tB1: b1 / seB1,
      tB2: b2 / seB2,
      r2
    };
  }

  function renderDiagnostik() {
    if (state.wilayah.length === 0) return;

    const klasterMap = new Map();
    const catatanKlaster = {
      "Metropolitan & Kampus":
        "Daya beli didorong konsentrasi mahasiswa, pekerja jasa, dan komuter harian. Surakarta, Salatiga, dan Banyumas menawarkan daya beli tinggi dengan UMK jauh di bawah Kota Semarang.",
      "Koridor Industri & Manufaktur":
        "UMK tinggi akibat struktur pabrik padat karya (Demak, Kendal, Kudus, Kab. Semarang), namun pengeluaran ritel per kapita tidak selalu setinggi pusat kota kampus.",
      "Penyangga & Wisata/Kuliner":
        "Kabupaten seperti Boyolali, Sragen, dan Klaten mencatat pengeluaran warga tinggi (di atas Rp 13,5 juta/thn) dengan UMK moderat, cocok untuk gerai keluarga dan kuliner tujuan.",
      "Agropolitan & Pasar Rakyat":
        "Ukuran populasi kabupaten besar namun pengeluaran per kapita masih di bawah Rp 11,9 juta/thn; membutuhkan format menu ekonomis dengan perputaran volume cepat."
    };

    state.wilayah.forEach((d) => {
      if (!klasterMap.has(d.klaster_ekonomi)) {
        klasterMap.set(d.klaster_ekonomi, []);
      }
      klasterMap.get(d.klaster_ekonomi).push(d);
    });

    const klasterArr = Array.from(klasterMap.entries())
      .map(([nama, list]) => {
        const avg = (fn) => list.reduce((s, x) => s + fn(x), 0) / list.length;
        return {
          nama,
          jumlah: list.length,
          rataPengeluaran: avg((x) => x.pengeluaran_2024),
          rataUmk: avg((x) => x.umk_2025),
          rataKepadatan: avg((x) => x.kepadatan),
          rataPdrb: avg((x) => x.laju_pdrb)
        };
      })
      .sort((a, b) => b.rataPengeluaran - a.rataPengeluaran);

    const wadahKlaster = document.getElementById("daftar-klaster-diagnostik");
    wadahKlaster.innerHTML = klasterArr
      .map(
        (k, idx) => `<article class="cluster-card${idx === 0 ? " is-highlight" : ""}">
          <h3>${k.nama} (${k.jumlah} Wilayah)</h3>
          <p style="margin:0; font-size:0.84rem; color:var(--ink-muted);">${catatanKlaster[k.nama] || ""}</p>
          <div class="cluster-stats">
            <div><strong>Rata-rata Daya Beli:</strong><br>Rp ${fmtInt.format(k.rataPengeluaran * 1000)}/thn</div>
            <div><strong>Rata-rata UMK 2025:</strong><br>${formatRupiah(k.rataUmk)}</div>
            <div><strong>Kepadatan Rata-rata:</strong><br>${fmtInt.format(k.rataKepadatan)} jiwa/km²</div>
            <div><strong>Laju PDRB Rata-rata:</strong><br>${fmtDec.format(k.rataPdrb)}%</div>
          </div>
        </article>`
      )
      .join("");

    const ols = hitungRegresiOLS(state.wilayah);
    document.getElementById("persamaan-ols").textContent =
      `Ŷ = ${fmtDec.format(ols.b0)} + ${fmtDec.format(ols.b1)}·(UMK_juta) + ${fmtDec.format(ols.b2)}·(Kepadatan_ribu)  |  R² = ${fmtDec.format(ols.r2 * 100)}%  (df = ${ols.df})`;

    const tKritis = 2.037;
    const barisOls = [
      {
        nama: "Konstanta (b0)",
        b: ols.b0,
        se: ols.seB0,
        t: ols.tB0,
        ket: "Tingkat dasar pengeluaran per kapita (ribu Rp/thn)"
      },
      {
        nama: "X1: UMK 2025 (juta Rp)",
        b: ols.b1,
        se: ols.seB1,
        t: ols.tB1,
        ket: Math.abs(ols.tB1) > tKritis ? "Signifikan mendorong daya beli namun menaikkan biaya staf" : "Pengaruh moderat lintas kabupaten/kota"
      },
      {
        nama: "X2: Kepadatan (ribu/km²)",
        b: ols.b2,
        se: ols.seB2,
        t: ols.tB2,
        ket: Math.abs(ols.tB2) > tKritis ? "Sangat signifikan: aglomerasi kota memicu konsumsi F&B tinggi" : "Pengaruh kepadatan tidak merata"
      }
    ];

    document.getElementById("tabel-regresi-ols").innerHTML = barisOls
      .map(
        (r) => `<tr>
          <td><strong>${r.nama}</strong></td>
          <td class="num-col">${fmtDec.format(r.b)}</td>
          <td class="num-col">${fmtDec.format(r.se)}</td>
          <td class="num-col">${fmtDec.format(r.t)}</td>
          <td>${r.ket}</td>
        </tr>`
      )
      .join("");

    document.getElementById("ringkasan-ols").textContent =
      ` Uji t dua sisi (α = 5%, t-tabel ≈ 2,037 untuk df = ${ols.df}) menunjukkan kepadatan perkotaan (t = ${fmtDec.format(ols.tB2)}) lebih kuat mendongkrak daya beli ketimbang sekadar tingginya UMK (t = ${fmtDec.format(ols.tB1)}). Ini menjelaskan mengapa kota padat dengan UMK menengah seperti Surakarta dan Salatiga sangat menguntungkan untuk ritel F&B.`;

    renderGrafikMusiman();
  }

  function renderGrafikMusiman() {
    const wadah = document.getElementById("grafik-musiman-wadah");
    const rows = state.triwulanan.filter((r) => r.pertumbuhan_akomodasi_mamin_persen !== "");
    if (rows.length === 0) {
      wadah.innerHTML = "<p>Data triwulanan belum tersedia.</p>";
      return;
    }

    const width = 760;
    const height = 250;
    const padLeft = 50;
    const padBottom = 48;
    const padTop = 24;
    const plotW = width - padLeft - 20;
    const plotH = height - padTop - padBottom;
    const maxY = 20;

    const groupW = plotW / rows.length;
    const barW = Math.min(28, groupW * 0.32);

    let barsSvg = "";
    rows.forEach((r, i) => {
      const mamin = Number(r.pertumbuhan_akomodasi_mamin_persen);
      const pdrb = Number(r.pertumbuhan_ekonomi_jateng_persen);
      const cx = padLeft + i * groupW + groupW / 2;

      const h1 = (mamin / maxY) * plotH;
      const y1 = padTop + plotH - h1;
      const h2 = (pdrb / maxY) * plotH;
      const y2 = padTop + plotH - h2;

      barsSvg += `
        <g>
          <rect x="${(cx - barW - 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${barW}" height="${h1.toFixed(1)}" fill="var(--color-accent)" stroke="var(--border-strong)" stroke-width="1.5"></rect>
          <text x="${(cx - barW / 2 - 2).toFixed(1)}" y="${(y1 - 5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-primary)">${fmtDec.format(mamin)}%</text>
          <rect x="${(cx + 2).toFixed(1)}" y="${y2.toFixed(1)}" width="${barW}" height="${h2.toFixed(1)}" fill="var(--color-data)" stroke="var(--border-strong)" stroke-width="1.5"></rect>
          <text x="${(cx + barW / 2 + 2).toFixed(1)}" y="${(y2 - 5).toFixed(1)}" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${fmtDec.format(pdrb)}%</text>
          <text x="${cx.toFixed(1)}" y="${height - 24}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-primary)">${r.periode}</text>
          <text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${r.basis_perbandingan}</text>
        </g>
      `;
    });

    wadah.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik perbandingan pertumbuhan PDRB Akomodasi Makan Minum terhadap Ekonomi Jawa Tengah 2023 sampai 2024">
        <line x1="${padLeft}" y1="${padTop}" x2="${padLeft}" y2="${padTop + plotH}" stroke="var(--border-strong)" stroke-width="1.5"></line>
        <line x1="${padLeft}" y1="${padTop + plotH}" x2="${width - 20}" y2="${padTop + plotH}" stroke="var(--border-strong)" stroke-width="1.5"></line>
        <rect x="${padLeft + 12}" y="4" width="12" height="12" fill="var(--color-accent)" stroke="var(--border-strong)"></rect>
        <text x="${padLeft + 30}" y="14" font-size="11" font-weight="700" fill="var(--ink-primary)">Akomodasi &amp; Makan Minum (%)</text>
        <rect x="${padLeft + 235}" y="4" width="12" height="12" fill="var(--color-data)" stroke="var(--border-strong)"></rect>
        <text x="${padLeft + 253}" y="14" font-size="11" font-weight="700" fill="var(--ink-primary)">PDRB Umum Jawa Tengah (%)</text>
        ${barsSvg}
      </svg>
    `;
  }

  function isiDropdownPrediktif() {
    const sel = document.getElementById("pilih-wilayah-prediktif");
    const sorted = [...state.wilayah].sort((a, b) => a.nama_wilayah.localeCompare(b.nama_wilayah, "id"));
    sel.innerHTML = sorted
      .map(
        (d) =>
          `<option value="${d.kode_bps}"${d.kode_bps === state.kodeTerpilih ? " selected" : ""}>${d.nama_wilayah} (UMK ${formatRupiah(d.umk_2025)})</option>`
      )
      .join("");
  }

  function renderPrediktif() {
    if (state.wilayah.length === 0) return;
    const sel = document.getElementById("pilih-wilayah-prediktif");
    const kode = sel.value || state.kodeTerpilih;
    const wilayah = state.wilayah.find((d) => d.kode_bps === kode) || state.wilayah[0];

    const harga = Math.max(5000, Number(document.getElementById("harga-prediktif").value) || 22000);
    const sewaTahunan = Math.max(0, Number(document.getElementById("sewa-prediktif").value) || 84000000);

    const lajuPermintaanTahunan = 0.6 * wilayah.pertumbuhan_pengeluaran + 0.4 * wilayah.laju_pdrb;
    const lajuBulanan = Math.pow(1 + lajuPermintaanTahunan / 100, 1 / 12) - 1;
    const porsiDasarHarian = estimasiPorsiHarian(wilayah, harga);
    const gajiBulanan = 4 * wilayah.umk_2025;
    const sewaBulanan = sewaTahunan / 12;

    const proyeksi = POLA_BULANAN.map((m, idx) => {
      const tren = Math.pow(1 + lajuBulanan, idx + 1);
      const porsiBulan = Math.round(porsiDasarHarian * 30 * m.indeks * tren);
      const omzet = porsiBulan * harga;
      const biayaNonSewa = omzet * (0.38 + OPS_OVERHEAD_RATIO) + gajiBulanan;
      const arusKasBersih = omzet - biayaNonSewa - sewaBulanan;
      return {
        ...m,
        porsiBulan,
        omzet,
        biayaNonSewa,
        sewaBulanan,
        arusKasBersih
      };
    });

    const totalOmzet = proyeksi.reduce((s, r) => s + r.omzet, 0);
    const totalKasBersih = proyeksi.reduce((s, r) => s + r.arusKasBersih, 0);

    document.getElementById("judul-grafik-prediktif").textContent =
      `PROYEKSI 12 BULAN: ${wilayah.nama_wilayah.toUpperCase()}`;

    document.getElementById("ringkasan-prediktif").innerHTML = `
      <div class="kpi-strip">
        <div class="kpi-label">Estimasi Pertumbuhan Permintaan 12 Bulan</div>
        <div class="kpi-value">+${fmtDec.format(lajuPermintaanTahunan)}% / tahun</div>
        <span class="benchmark-source">Bobot 60% tren pengeluaran riil + 40% laju PDRB BPS</span>
      </div>
      <div class="kpi-strip">
        <div class="kpi-label">Proyeksi Omzet Kotor Tahun Pertama</div>
        <div class="kpi-value">${formatRupiah(totalOmzet)}</div>
        <span class="benchmark-source">Basis ${fmtInt.format(porsiDasarHarian)} porsi/hari sebelum musiman</span>
      </div>
      <div class="kpi-strip">
        <div class="kpi-label">Akumulasi Arus Kas Bersih 12 Bulan</div>
        <div class="kpi-value" style="color:${totalKasBersih >= 0 ? "var(--ink-primary)" : "var(--color-accent)"};">${formatRupiah(totalKasBersih)}</div>
        <span class="benchmark-source">Setelah gaji 4 staf UMK (${formatRupiah(gajiBulanan)}/bln) &amp; sewa</span>
      </div>
    `;

    // Draw 12-month net cashflow SVG chart with zero baseline
    const width = 760;
    const height = 230;
    const padL = 68;
    const padR = 16;
    const padT = 24;
    const padB = 38;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const vals = proyeksi.map((p) => p.arusKasBersih);
    const maxAbs = Math.max(1000000, ...vals.map((v) => Math.abs(v)));
    const minVal = Math.min(0, ...vals);
    const maxVal = Math.max(0, ...vals);
    const span = maxVal - minVal || maxAbs;
    const zeroY = padT + (maxVal / span) * plotH;
    const stepW = plotW / proyeksi.length;
    const barW = Math.min(34, stepW * 0.62);

    const bars = proyeksi
      .map((p, i) => {
        const x = padL + i * stepW + (stepW - barW) / 2;
        const barH = Math.max(2, (Math.abs(p.arusKasBersih) / span) * plotH);
        const y = p.arusKasBersih >= 0 ? zeroY - barH : zeroY;
        const fill = p.arusKasBersih >= 0 ? "var(--color-data)" : "var(--color-accent)";
        const juta = (p.arusKasBersih / 1e6).toFixed(1);
        const labelY = p.arusKasBersih >= 0 ? y - 5 : y + barH + 12;
        return `
          <g>
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" fill="${fill}" stroke="var(--border-strong)" stroke-width="1.25"></rect>
            <text x="${(x + barW / 2).toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--ink-primary)">${juta}jt</text>
            <text x="${(x + barW / 2).toFixed(1)}" y="${height - 12}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--ink-muted)">B${i + 1}</text>
          </g>
        `;
      })
      .join("");

    document.getElementById("grafik-prediktif-wadah").innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik arus kas bersih bulanan selama 12 bulan dalam juta Rupiah">
        <line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${width - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-width="1.5"></line>
        <text x="${padL - 8}" y="${(zeroY + 4).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="var(--ink-muted)">Rp 0</text>
        ${bars}
      </svg>
    `;

    document.getElementById("tabel-prediktif-bulanan").innerHTML = proyeksi
      .map(
        (p) => `<tr>
          <td><strong>${p.bulan}</strong></td>
          <td>${p.faktor}</td>
          <td class="num-col">${fmtDec.format(p.indeks)}x</td>
          <td class="num-col">${fmtInt.format(p.porsiBulan)}</td>
          <td class="num-col">${formatRupiah(p.omzet)}</td>
          <td class="num-col">${formatRupiah(p.biayaNonSewa)}</td>
          <td class="num-col">${formatRupiah(p.sewaBulanan)}</td>
          <td class="num-col"><strong>${formatRupiah(p.arusKasBersih)}</strong></td>
        </tr>`
      )
      .join("");
  }

  function jalankanSimulasiPreskriptif() {
    if (state.wilayah.length === 0) return;

    const sewaInput = Number(document.getElementById("sim-anggaran-sewa").value);
    const hargaInput = Number(document.getElementById("sim-harga-jual").value);
    const marginPersen = Number(document.getElementById("sim-target-margin").value);
    const jumlahStaf = Number(document.getElementById("sim-jumlah-staf").value);
    const hppPersen = Number(document.getElementById("sim-rasio-hpp").value);

    const pesanValidasi = document.getElementById("pesan-validasi-sim");
    const wadah = document.getElementById("wadah-rekomendasi");
    const kosong = document.getElementById("kosong-rekomendasi");

    if (
      Number.isNaN(sewaInput) ||
      Number.isNaN(hargaInput) ||
      Number.isNaN(marginPersen) ||
      Number.isNaN(jumlahStaf) ||
      Number.isNaN(hppPersen) ||
      sewaInput < 0 ||
      hargaInput < 5000 ||
      jumlahStaf < 1
    ) {
      pesanValidasi.hidden = false;
      pesanValidasi.textContent = "Periksa kembali input: harga minimal Rp 5.000, staf minimal 1 orang, dan anggaran sewa tidak negatif.";
      return;
    }

    if (hppPersen + marginPersen + OPS_OVERHEAD_RATIO * 100 >= 92) {
      pesanValidasi.hidden = false;
      pesanValidasi.textContent =
        "Total HPP + Target Margin + Operasional (8%) mencapai atau melebihi 92% omzet, tidak menyisakan ruang untuk gaji staf UMK dan sewa.";
      wadah.innerHTML = "";
      kosong.hidden = false;
      return;
    }

    pesanValidasi.hidden = true;

    const targetMargin = marginPersen / 100;
    const rasioHpp = hppPersen / 100;
    const kontribusiPerPorsi = hargaInput * (1 - rasioHpp - OPS_OVERHEAD_RATIO);

    const hasil = state.wilayah.map((d) => {
      const porsiHarian = estimasiPorsiHarian(d, hargaInput);
      const omzetTahunan = porsiHarian * 30 * 12 * hargaInput;
      const gajiTahunan = jumlahStaf * d.umk_2025 * 12;
      const batasSewaAman = omzetTahunan * (1 - rasioHpp - OPS_OVERHEAD_RATIO - targetMargin) - gajiTahunan;
      const labaBersihAktual = omzetTahunan * (1 - rasioHpp - OPS_OVERHEAD_RATIO) - gajiTahunan - sewaInput;
      const marginAktual = (labaBersihAktual / omzetTahunan) * 100;
      const porsiImpasHarian = Math.ceil((gajiTahunan + sewaInput) / (kontribusiPerPorsi * 360));
      const selisihSewaAman = batasSewaAman - sewaInput;

      return {
        ...d,
        porsiHarian,
        omzetTahunan,
        gajiTahunan,
        batasSewaAman,
        labaBersihAktual,
        marginAktual,
        porsiImpasHarian,
        selisihSewaAman
      };
    });

    const layakPositif = hasil.filter((h) => h.batasSewaAman > 0);
    if (layakPositif.length === 0) {
      wadah.innerHTML = "";
      kosong.hidden = false;
      return;
    }

    kosong.hidden = true;

    const urut = layakPositif.sort((a, b) => {
      const aMasuk = a.batasSewaAman >= sewaInput ? 1 : 0;
      const bMasuk = b.batasSewaAman >= sewaInput ? 1 : 0;
      if (aMasuk !== bMasuk) return bMasuk - aMasuk;
      return b.selisihSewaAman - a.selisihSewaAman;
    });

    const top3 = urut.slice(0, 3);

    wadah.innerHTML = top3
      .map((r, idx) => {
        const masukAnggaran = r.batasSewaAman >= sewaInput;
        const statusSewa = masukAnggaran
          ? `Aman: anggaran Anda hemat ${formatRupiah(r.selisihSewaAman)} di bawah batas maksimum`
          : `Perlu negosiasi sewa: turunkan sewa minimal ${formatRupiah(Math.abs(r.selisihSewaAman))} agar target margin ${marginPersen}% tercapai`;

        return `<article class="rank-card${idx === 0 ? " rank-1" : ""}">
          <div class="rank-head">
            <div>
              <span class="rank-badge">PERINGKAT #${idx + 1}</span>
              <h3 style="margin:0.4rem 0 0; font-size:1.25rem;">${r.nama_wilayah}</h3>
              <span style="font-size:0.84rem; color:var(--ink-muted);">${r.klaster_ekonomi} | UMK 2025: ${formatRupiah(r.umk_2025)}/bln</span>
            </div>
            <div style="text-align:right;">
              <div style="font-size:0.78rem; color:var(--ink-muted);">Margin Bersih pada Sewa Input</div>
              <strong style="font-size:1.3rem;">${fmtDec.format(r.marginAktual)}%</strong>
            </div>
          </div>

          <dl class="metric-pairs">
            <div class="metric-pair">
              <dt>Estimasi Permintaan Harian &amp; Titik Impas</dt>
              <dd>${fmtInt.format(r.porsiHarian)} porsi/hari (Impas: ${fmtInt.format(r.porsiImpasHarian)} porsi/hari)</dd>
            </div>
            <div class="metric-pair">
              <dt>Proyeksi Omzet Kotor Tahunan</dt>
              <dd>${formatRupiah(r.omzetTahunan)}</dd>
            </div>
            <div class="metric-pair">
              <dt>Total Gaji ${jumlahStaf} Staf Setahun (UMK Resmi)</dt>
              <dd>${formatRupiah(r.gajiTahunan)}</dd>
            </div>
            <div class="metric-pair">
              <dt>Estimasi Laba Bersih Tahun Pertama</dt>
              <dd>${formatRupiah(r.labaBersihAktual)}</dd>
            </div>
          </dl>

          <div class="rent-ceiling-callout">
            <div>
              <div style="font-size:0.8rem; font-weight:700;">BATAS MAKSIMAL BIAYA SEWA TAHUNAN YANG AMAN</div>
              <div style="font-size:1.2rem; font-weight:800; color:var(--color-accent);">${formatRupiah(r.batasSewaAman)} / tahun</div>
              <div style="font-size:0.8rem; color:var(--ink-muted);">${statusSewa}</div>
            </div>
            <button type="button" class="btn btn-compact tombol-pilih-sim" data-kode="${r.kode_bps}">
              Buka di Proyeksi 12 Bulan
            </button>
          </div>
        </article>`;
      })
      .join("");

    wadah.querySelectorAll(".tombol-pilih-sim").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kode = btn.getAttribute("data-kode");
        state.kodeTerpilih = kode;
        document.getElementById("pilih-wilayah-prediktif").value = kode;
        document.getElementById("harga-prediktif").value = String(hargaInput);
        document.getElementById("sewa-prediktif").value = String(sewaInput);
        renderDeskriptif();
        renderPrediktif();
        document.getElementById("prediktif").scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  function renderSemua() {
    isiDropdownPrediktif();
    renderDeskriptif();
    renderDiagnostik();
    renderPrediktif();
    jalankanSimulasiPreskriptif();
  }

  async function muatDataBawaan() {
    setStatusGlobal("loading", "Memuat data resmi 35 Kabupaten/Kota BPS Provinsi Jawa Tengah...");
    try {
      const [resKab, resTri] = await Promise.all([
        fetch("data/bps_jateng_35_kabkota.csv"),
        fetch("data/bps_jateng_akomodasi_triwulanan.csv")
      ]);

      if (!resKab.ok || !resTri.ok) {
        throw new Error("Gagal mengambil berkas CSV bawaan dari direktori data/.");
      }

      const [txtKab, txtTri] = await Promise.all([resKab.text(), resTri.text()]);
      state.wilayah = enrichWilayah(parseCSV(txtKab));
      state.triwulanan = parseCSV(txtTri);

      setStatusGlobal("hidden", "");
      renderSemua();
    } catch (err) {
      setStatusGlobal(
        "error",
        `Gagal memuat data: ${err.message}. Pastikan halaman dibuka melalui peladen HTTP lokal atau GitHub Pages.`,
        true
      );
    }
  }

  function siapkanInteraksi() {
    // Theme toggle (R-21, R-34)
    const tombolTema = document.getElementById("tombol-tema");
    const temaTersimpan = localStorage.getItem("lokasite-theme");
    if (temaTersimpan === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
      tombolTema.setAttribute("aria-pressed", "true");
      tombolTema.textContent = "Mode Terang";
    }

    tombolTema.addEventListener("click", () => {
      const gelap = document.documentElement.getAttribute("data-theme") === "dark";
      const target = gelap ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", target);
      localStorage.setItem("lokasite-theme", target);
      tombolTema.setAttribute("aria-pressed", String(!gelap));
      tombolTema.textContent = gelap ? "Mode Gelap" : "Mode Terang";
    });

    // Mobile drawer menu with Escape and focus return (R-26, R-32)
    const tombolMenu = document.getElementById("tombol-menu");
    const laci = document.getElementById("menu-seluler");

    const tutupMenu = (kembalikanFokus = false) => {
      laci.hidden = true;
      tombolMenu.setAttribute("aria-expanded", "false");
      if (kembalikanFokus) tombolMenu.focus();
    };

    tombolMenu.addEventListener("click", () => {
      const terbuka = tombolMenu.getAttribute("aria-expanded") === "true";
      if (terbuka) {
        tutupMenu(false);
      } else {
        laci.hidden = false;
        tombolMenu.setAttribute("aria-expanded", "true");
      }
    });

    document.querySelectorAll(".mobile-nav-item").forEach((link) => {
      link.addEventListener("click", () => tutupMenu(false));
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !laci.hidden) {
        tutupMenu(true);
      }
    });

    // Descriptive filters & sorting
    document.getElementById("cari-wilayah").addEventListener("input", (ev) => {
      state.cari = ev.target.value;
      renderDeskriptif();
    });

    document.getElementById("filter-klaster").addEventListener("change", (ev) => {
      state.klaster = ev.target.value;
      renderDeskriptif();
    });

    document.getElementById("metrik-peta").addEventListener("change", (ev) => {
      state.metrikPeta = ev.target.value;
      renderPeta();
    });

    const resetFilter = () => {
      state.cari = "";
      state.klaster = "SEMUA";
      document.getElementById("cari-wilayah").value = "";
      document.getElementById("filter-klaster").value = "SEMUA";
      renderDeskriptif();
    };

    document.getElementById("reset-filter-deskriptif").addEventListener("click", resetFilter);
    document.getElementById("tombol-reset-kosong").addEventListener("click", resetFilter);

    document.querySelectorAll("thead .sort-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kol = btn.getAttribute("data-sort");
        if (state.sortKolom === kol) {
          state.sortNaik = !state.sortNaik;
        } else {
          state.sortKolom = kol;
          state.sortNaik = kol === "nama_wilayah";
        }
        renderTabelDeskriptif();
      });
    });

    document.getElementById("tombol-kirim-prediktif").addEventListener("click", () => {
      document.getElementById("pilih-wilayah-prediktif").value = state.kodeTerpilih;
      renderPrediktif();
      document.getElementById("prediktif").scrollIntoView({ behavior: "smooth" });
    });

    // Predictive inputs
    ["pilih-wilayah-prediktif", "harga-prediktif", "sewa-prediktif"].forEach((id) => {
      document.getElementById(id).addEventListener("change", renderPrediktif);
      document.getElementById(id).addEventListener("input", renderPrediktif);
    });

    // Prescriptive simulator form
    document.getElementById("form-simulasi").addEventListener("submit", (ev) => {
      ev.preventDefault();
      jalankanSimulasiPreskriptif();
    });

    const setStandarSimulasi = () => {
      document.getElementById("sim-anggaran-sewa").value = "90000000";
      document.getElementById("sim-harga-jual").value = "22000";
      document.getElementById("sim-target-margin").value = "18";
      document.getElementById("sim-jumlah-staf").value = "4";
      document.getElementById("sim-rasio-hpp").value = "38";
      jalankanSimulasiPreskriptif();
    };

    document.getElementById("reset-simulasi").addEventListener("click", setStandarSimulasi);
    document.getElementById("tombol-standar-rekomendasi").addEventListener("click", setStandarSimulasi);

    // Custom CSV upload with error recovery (R-27)
    document.getElementById("unggah-csv").addEventListener("change", async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const rows = enrichWilayah(parseCSV(text));
        state.wilayah = rows;
        state.kodeTerpilih = rows[0].kode_bps;
        setStatusGlobal(
          "loading",
          `Berhasil memuat ${rows.length} wilayah dari berkas '${file.name}'.`,
          true
        );
        renderSemua();
      } catch (err) {
        setStatusGlobal(
          "error",
          `Berkas '${file.name}' ditolak: ${err.message}`,
          true
        );
      }
    });

    document.getElementById("tombol-pulihkan-data").addEventListener("click", () => {
      document.getElementById("unggah-csv").value = "";
      muatDataBawaan();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    siapkanInteraksi();
    muatDataBawaan();
  });
})();
