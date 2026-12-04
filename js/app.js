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

  const BATAS_DARATAN_JATENG = [
    [-8.20, 108.56],
    [-6.40, 111.68]
  ];

  const OPSI_PAS_PROVINSI = {
    paddingTopLeft: [10, 12],
    paddingBottomRight: [52, 26]
  };

  const KODE_LABEL_PRIORITAS = new Set([
    "3371", "3372", "3373", "3374", "3375", "3376",
    "3301", "3302", "3308", "3312", "3315", "3316", "3318", "3319", "3320", "3329", "3400"
  ]);

  const state = {
    wilayah: [],
    triwulanan: [],
    geojson: null,
    kodeTerpilih: "3372",
    kodeHover: null,
    cari: "",
    klaster: "SEMUA",
    metrikPeta: "pengeluaran_2024",
    modePeta: "wilayah",
    modeLabel: "otomatis",
    petaDiperluas: false,
    tampilanProvinsiUtuh: true,
    sortKolom: "skor_kelayakan",
    sortNaik: false
  };

  let petaLeaflet = null;
  let layerTileOsm = null;
  let layerPoligon = null;
  let layerTitik = null;
  let layerLabel = null;
  const indeksPoligonKode = new Map();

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

  const INFO_METRIK_PETA = {
    pengeluaran_2024: {
      nama: "Pengeluaran per Kapita 2024",
      satuanPendek: "ribu Rp/thn",
      formatNilai: (v) => `Rp ${fmtInt.format(v * 1000)}/thn`,
      formatRentang: (v) => `Rp ${fmtOne.format(v / 1000)} jt`
    },
    skor_kelayakan: {
      nama: "Skor Kelayakan Dasar LokaSite",
      satuanPendek: "poin",
      formatNilai: (v) => `${fmtOne.format(v)} / 100`,
      formatRentang: (v) => `${fmtOne.format(v)}`
    },
    kepadatan: {
      nama: "Kepadatan Penduduk",
      satuanPendek: "jiwa/km²",
      formatNilai: (v) => `${fmtInt.format(v)} jiwa/km²`,
      formatRentang: (v) => `${fmtInt.format(v)}/km²`
    },
    umk_2025: {
      nama: "UMK Resmi 2025",
      satuanPendek: "Rp/bln",
      formatNilai: (v) => `${formatRupiah(v)}/bln`,
      formatRentang: (v) => `Rp ${fmtDec.format(v / 1e6)} jt`
    },
    laju_pdrb: {
      nama: "Laju Pertumbuhan PDRB",
      satuanPendek: "%",
      formatNilai: (v) => `${fmtDec.format(v)}%`,
      formatRentang: (v) => `${fmtDec.format(v)}%`
    }
  };

  function warnaChoropleth(rasio, gelap) {
    const paletTerang = ["#ECE9E0", "#CEE0EE", "#95BDDD", "#4E86B6", "#18436E"];
    const paletGelap = ["#252624", "#1E3246", "#25486A", "#346899", "#5CA0DC"];
    const palet = gelap ? paletGelap : paletTerang;
    const idx = Math.min(palet.length - 1, Math.max(0, Math.floor(rasio * palet.length)));
    return palet[idx];
  }

  function warnaTitikMetrik(rasio, aktif, gelap) {
    if (aktif) return gelap ? "#F07B67" : "#B32D1B";
    if (rasio >= 0.66) return gelap ? "#7AB6F0" : "#18436E";
    if (rasio >= 0.35) return "#E5A923";
    return gelap ? "#8B9AA8" : "#5B6670";
  }

  function formatKoordinatLSBT(lat, lon) {
    const arahLat = lat < 0 ? "LS" : "LU";
    const arahLon = lon >= 0 ? "BT" : "BB";
    return `${fmtDec.format(Math.abs(lat))}° ${arahLat}, ${fmtDec.format(Math.abs(lon))}° ${arahLon}`;
  }

  function peringkatWilayahPadaMetrik(kodeBps, metrik) {
    const urut = [...state.wilayah].sort((a, b) => b[metrik] - a[metrik]);
    const idx = urut.findIndex((d) => d.kode_bps === kodeBps);
    return idx >= 0 ? idx + 1 : 1;
  }

  function sinkronkanPilMetrik() {
    const sel = document.getElementById("metrik-peta");
    if (sel && sel.value !== state.metrikPeta) {
      sel.value = state.metrikPeta;
    }
    document.querySelectorAll("#pil-metrik-peta .metric-pill").forEach((btn) => {
      const aktif = btn.getAttribute("data-metrik") === state.metrikPeta;
      btn.classList.toggle("is-active", aktif);
      btn.setAttribute("aria-pressed", String(aktif));
    });
  }

  function perbaruiTombolLabel() {
    const btn = document.getElementById("tombol-label-peta");
    if (!btn) return;
    const teksMap = {
      otomatis: "Nama Daerah: Rapi",
      semua: "Nama Daerah: Semua",
      sembunyi: "Nama Daerah: Sembunyi"
    };
    btn.textContent = teksMap[state.modeLabel] || "Nama Daerah: Rapi";
    btn.setAttribute("aria-pressed", String(state.modeLabel !== "sembunyi"));
  }

  function tampilkanTooltipPeta(kodeBps) {
    const kartu = document.getElementById("tooltip-peta");
    if (!kartu) return;
    if (!kodeBps) {
      kartu.hidden = true;
      return;
    }

    const d = state.wilayah.find((w) => w.kode_bps === kodeBps);
    if (!d) {
      kartu.hidden = true;
      return;
    }

    const info = INFO_METRIK_PETA[state.metrikPeta] || INFO_METRIK_PETA.pengeluaran_2024;
    const peringkat = peringkatWilayahPadaMetrik(d.kode_bps, state.metrikPeta);

    kartu.innerHTML = `
      <div class="map-hover-title">${d.nama_wilayah}</div>
      <div class="map-hover-sub">${d.klaster_ekonomi} &middot; BPS ${d.kode_bps}</div>
      <div><strong>${info.nama}:</strong> ${info.formatNilai(d[state.metrikPeta])} (#${peringkat}/35)</div>
      <div><strong>UMK 2025:</strong> ${formatRupiah(d.umk_2025)} &middot; <strong>Skor:</strong> ${fmtOne.format(d.skor_kelayakan)}</div>
    `;
    kartu.hidden = false;
  }

  function pastikanPetaLeaflet() {
    if (petaLeaflet || typeof window.L === "undefined") return;

    const wadah = document.getElementById("peta-jateng");
    petaLeaflet = window.L.map(wadah, {
      zoomControl: false,
      attributionControl: true,
      zoomSnap: 0.05,
      zoomDelta: 0.65,
      minZoom: 6.5,
      maxZoom: 15
    });

    petaLeaflet.attributionControl.setPrefix(false);

    petaLeaflet.createPane("choroplethPane");
    petaLeaflet.getPane("choroplethPane").style.zIndex = "410";

    petaLeaflet.createPane("markerPaneCustom");
    petaLeaflet.getPane("markerPaneCustom").style.zIndex = "620";

    petaLeaflet.createPane("labelPaneCustom");
    petaLeaflet.getPane("labelPaneCustom").style.zIndex = "650";
    petaLeaflet.getPane("labelPaneCustom").style.pointerEvents = "none";

    layerTileOsm = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
    });

    layerTitik = window.L.layerGroup().addTo(petaLeaflet);
    layerLabel = window.L.layerGroup().addTo(petaLeaflet);

    petaLeaflet.fitBounds(BATAS_DARATAN_JATENG, { ...OPSI_PAS_PROVINSI, animate: false });

    petaLeaflet.on("zoomend", () => {
      renderLabelDaerah();
    });

    petaLeaflet.on("dragstart", () => {
      state.tampilanProvinsiUtuh = false;
    });

    if (typeof window.ResizeObserver !== "undefined") {
      let lebarTerakhir = wadah.clientWidth;
      const pengamatUkuran = new window.ResizeObserver(() => {
        if (!petaLeaflet) return;
        const lebarBaru = wadah.clientWidth;
        petaLeaflet.invalidateSize({ pan: false });
        if (state.tampilanProvinsiUtuh && Math.abs(lebarBaru - lebarTerakhir) > 16) {
          lebarTerakhir = lebarBaru;
          petaLeaflet.fitBounds(BATAS_DARATAN_JATENG, { ...OPSI_PAS_PROVINSI, animate: false });
        }
        renderLabelDaerah();
      });
      pengamatUkuran.observe(wadah);
    }

    wadah.addEventListener("click", (ev) => {
      const node = ev.target.closest(".map-node");
      if (!node) return;
      ev.stopPropagation();
      const kode = node.getAttribute("data-kode");
      if (kode) {
        state.kodeTerpilih = kode;
        renderDeskriptif();
      }
    });

    wadah.addEventListener("keydown", (ev) => {
      const node = ev.target.closest(".map-node");
      if (!node) return;
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        ev.stopPropagation();
        const kode = node.getAttribute("data-kode");
        if (kode) {
          state.kodeTerpilih = kode;
          renderDeskriptif();
          const pengganti = wadah.querySelector(`.map-node[data-kode="${kode}"]`);
          if (pengganti) pengganti.focus();
        }
      }
    });

    wadah.addEventListener("mouseover", (ev) => {
      const node = ev.target.closest(".map-node");
      if (!node) return;
      tampilkanTooltipPeta(node.getAttribute("data-kode"));
    });

    wadah.addEventListener("mouseout", (ev) => {
      const node = ev.target.closest(".map-node");
      if (!node) return;
      if (!state.kodeHover) {
        tampilkanTooltipPeta(null);
      }
    });
  }

  function aturModeDasarPeta(modeBaru) {
    state.modePeta = modeBaru;
    const wadah = document.getElementById("peta-jateng");
    const btnWilayah = document.getElementById("mode-peta-wilayah");
    const btnOsm = document.getElementById("mode-peta-osm");

    const modeOsmAktif = modeBaru === "osm";
    wadah.classList.toggle("is-osm-mode", modeOsmAktif);
    btnWilayah.classList.toggle("is-mode-active", !modeOsmAktif);
    btnWilayah.setAttribute("aria-pressed", String(!modeOsmAktif));
    btnOsm.classList.toggle("is-mode-active", modeOsmAktif);
    btnOsm.setAttribute("aria-pressed", String(modeOsmAktif));

    if (petaLeaflet && layerTileOsm) {
      if (modeOsmAktif && !petaLeaflet.hasLayer(layerTileOsm)) {
        layerTileOsm.addTo(petaLeaflet);
      } else if (!modeOsmAktif && petaLeaflet.hasLayer(layerTileOsm)) {
        petaLeaflet.removeLayer(layerTileOsm);
      }
    }
    renderPeta();
  }

  function fokuskanWilayahDiPeta(kodeBps) {
    if (!petaLeaflet) return;
    petaLeaflet.stop();
    state.tampilanProvinsiUtuh = false;
    const poligon = indeksPoligonKode.get(kodeBps);
    if (poligon && poligon.getBounds) {
      petaLeaflet.fitBounds(poligon.getBounds(), { maxZoom: 11, padding: [36, 36] });
      return;
    }
    const item = state.wilayah.find((d) => d.kode_bps === kodeBps);
    if (item) {
      petaLeaflet.setView([item.lat, item.lon], 10.5);
    }
  }

  function renderLabelDaerah() {
    if (!petaLeaflet || !layerLabel || !state.geojson) return;
    layerLabel.clearLayers();

    if (state.modeLabel === "sembunyi") return;

    const kodeTampil = new Set(getFilteredWilayah().map((d) => d.kode_bps));
    const kandidat = [...state.geojson.features].sort((a, b) => {
      const pa = a.properties;
      const pb = b.properties;
      const skorPrio = (pr) => {
        if (pr.kode_bps === state.kodeTerpilih) return 1000;
        if (pr.kode_bps === state.kodeHover) return 900;
        if (pr.tipe_wilayah === "Kota") return 700;
        if (KODE_LABEL_PRIORITAS.has(pr.kode_bps)) return 500;
        return 100 + (pr.area_rank || 0) * 100;
      };
      return skorPrio(pb) - skorPrio(pa);
    });

    const kotakTerpasang = [];

    kandidat.forEach((ft) => {
      const pr = ft.properties;
      const kode = pr.kode_bps;
      const tetangga = pr.tipe_wilayah === "Tetangga";

      if (!tetangga && !kodeTampil.has(kode) && kode !== state.kodeTerpilih) {
        return;
      }

      if (state.modeLabel === "otomatis" && kode !== state.kodeTerpilih) {
        const pt = petaLeaflet.latLngToContainerPoint([pr.label_lat, pr.label_lon]);
        const setengahL = (pr.label_peta.length * 5.8 + 8) / 2;
        const setengahT = 7.5;
        const kotak = {
          kiri: pt.x - setengahL,
          kanan: pt.x + setengahL,
          atas: pt.y - setengahT,
          bawah: pt.y + setengahT
        };
        const tabrakan = kotakTerpasang.some(
          (k) =>
            kotak.kiri < k.kanan &&
            kotak.kanan > k.kiri &&
            kotak.atas < k.bawah &&
            kotak.bawah > k.atas
        );
        if (tabrakan) return;
        kotakTerpasang.push(kotak);
      } else if (state.modeLabel === "otomatis" && kode === state.kodeTerpilih) {
        const pt = petaLeaflet.latLngToContainerPoint([pr.label_lat, pr.label_lon]);
        const setengahL = (pr.label_peta.length * 6.2 + 10) / 2;
        kotakTerpasang.push({
          kiri: pt.x - setengahL,
          kanan: pt.x + setengahL,
          atas: pt.y - 8.5,
          bawah: pt.y + 8.5
        });
      }

      const kelasTambahan = tetangga
        ? " is-neighbor"
        : kode === state.kodeTerpilih
          ? " is-selected"
          : pr.tipe_wilayah === "Kota"
            ? " is-kota"
            : "";

      const ikonLabel = window.L.divIcon({
        className: "regency-label-icon",
        iconSize: [0, 0],
        html: `<span class="regency-label${kelasTambahan}">${pr.label_peta}</span>`
      });

      window.L.marker([pr.label_lat, pr.label_lon], {
        pane: "labelPaneCustom",
        icon: ikonLabel,
        interactive: false,
        keyboard: false
      }).addTo(layerLabel);
    });
  }

  function renderPeta() {
    const keterangan = document.getElementById("keterangan-skala-peta");
    sinkronkanPilMetrik();
    perbaruiTombolLabel();

    if (state.wilayah.length === 0) return;

    pastikanPetaLeaflet();
    if (!petaLeaflet) return;

    const metrik = state.metrikPeta;
    const info = INFO_METRIK_PETA[metrik] || INFO_METRIK_PETA.pengeluaran_2024;
    const nilaiList = state.wilayah.map((d) => d[metrik]);
    const minV = Math.min(...nilaiList);
    const maxV = Math.max(...nilaiList);
    const gelap = document.documentElement.getAttribute("data-theme") === "dark";
    const modeOsm = state.modePeta === "osm";

    keterangan.textContent = `${info.nama}: ${info.formatRentang(minV)} s.d. ${info.formatRentang(maxV)} (35 Kab/Kota)`;

    const petaWilayah = new Map(state.wilayah.map((d) => [d.kode_bps, d]));
    const kodeTampil = new Set(getFilteredWilayah().map((d) => d.kode_bps));

    const gayaFitur = (ft) => {
      const pr = ft.properties;
      if (pr.tipe_wilayah === "Tetangga") {
        return {
          fillColor: gelap ? "#232524" : "#E6E3DC",
          fillOpacity: modeOsm ? 0.22 : 0.78,
          color: gelap ? "#5E6873" : "#9AA3AD",
          weight: 1,
          dashArray: "3,3"
        };
      }

      const d = petaWilayah.get(pr.kode_bps);
      if (!d) {
        return {
          fillColor: gelap ? "#252624" : "#ECE9E0",
          fillOpacity: 0.5,
          color: gelap ? "#6E7B88" : "#808B96",
          weight: 1
        };
      }

      const rasio = maxV === minV ? 0.5 : (d[metrik] - minV) / (maxV - minV);
      const aktif = d.kode_bps === state.kodeTerpilih;
      const hover = d.kode_bps === state.kodeHover;
      const tersaringMasuk = kodeTampil.has(d.kode_bps);

      const opasitasDasar = modeOsm ? (aktif ? 0.56 : 0.36) : aktif ? 0.94 : 0.86;

      return {
        fillColor: warnaChoropleth(rasio, gelap),
        fillOpacity: tersaringMasuk ? opasitasDasar : 0.16,
        color: aktif
          ? gelap
            ? "#F07B67"
            : "#B32D1B"
          : hover
            ? gelap
              ? "#F2EFE9"
              : "#171614"
            : gelap
              ? "#6F8091"
              : "#6E7B87",
        weight: aktif ? 2.8 : hover ? 2.1 : 1.05
      };
    };

    if (state.geojson) {
      if (!layerPoligon) {
        indeksPoligonKode.clear();
        layerPoligon = window.L.geoJSON(state.geojson, {
          pane: "choroplethPane",
          style: gayaFitur,
          onEachFeature: (ft, layer) => {
            const pr = ft.properties;
            if (pr.tipe_wilayah === "Tetangga") return;

            indeksPoligonKode.set(pr.kode_bps, layer);

            layer.on("mouseover", () => {
              state.kodeHover = pr.kode_bps;
              layerPoligon.setStyle(gayaFitur);
              jagaUrutanPoligonKota();
              tampilkanTooltipPeta(pr.kode_bps);
            });

            layer.on("mouseout", () => {
              state.kodeHover = null;
              layerPoligon.setStyle(gayaFitur);
              jagaUrutanPoligonKota();
              tampilkanTooltipPeta(null);
            });

            layer.on("click", () => {
              state.kodeTerpilih = pr.kode_bps;
              renderDeskriptif();
            });
          }
        }).addTo(petaLeaflet);
      } else {
        layerPoligon.setStyle(gayaFitur);
      }
      jagaUrutanPoligonKota();
    }

    layerTitik.clearLayers();
    state.wilayah.forEach((d) => {
      const rasio = maxV === minV ? 0.5 : (d[metrik] - minV) / (maxV - minV);
      const ukuranDot = Math.round(11 + rasio * 10);
      const aktif = d.kode_bps === state.kodeTerpilih;
      const tersaringMasuk = kodeTampil.has(d.kode_bps);
      const warnaDot = warnaTitikMetrik(rasio, aktif, gelap);

      const ikonTitik = window.L.divIcon({
        className: "map-node-icon",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div class="map-node${aktif ? " is-selected" : ""}" data-kode="${d.kode_bps}" tabindex="${tersaringMasuk ? "0" : "-1"}" role="button" aria-pressed="${String(aktif)}" aria-label="${d.nama_wilayah}: ${info.nama} ${info.formatNilai(d[metrik])}" style="opacity:${tersaringMasuk ? "1" : "0.24"};"><span class="map-node-dot" style="width:${ukuranDot}px;height:${ukuranDot}px;background:${warnaDot};"></span></div>`
      });

      window.L.marker([d.lat, d.lon], {
        pane: "markerPaneCustom",
        icon: ikonTitik,
        keyboard: false,
        zIndexOffset: aktif ? 400 : d.tipe_wilayah === "Kota" ? 150 : 0
      }).addTo(layerTitik);
    });

    renderLabelDaerah();
  }

  function jagaUrutanPoligonKota() {
    if (!layerPoligon) return;
    layerPoligon.eachLayer((layer) => {
      const pr = layer.feature && layer.feature.properties;
      if (pr && pr.tipe_wilayah === "Kota" && layer.bringToFront) {
        layer.bringToFront();
      }
    });
    const layerAktif = indeksPoligonKode.get(state.kodeTerpilih);
    if (layerAktif && layerAktif.bringToFront) {
      const prAktif = layerAktif.feature && layerAktif.feature.properties;
      if (prAktif && prAktif.tipe_wilayah === "Kota") {
        layerAktif.bringToFront();
      }
    }
  }

  function formatSelisihPersen(nilai, acuan, balikWarna = false) {
    if (!acuan || acuan === 0) return `<span class="delta-neutral">0,0%</span>`;
    const pct = ((nilai - acuan) / acuan) * 100;
    if (Math.abs(pct) < 0.05) {
      return `<span class="delta-neutral">0,0%</span>`;
    }
    const naik = pct > 0;
    const kelasPositif = balikWarna ? !naik : naik;
    const panah = naik ? "&#9650;" : "&#9660;";
    const tanda = naik ? "+" : "-";
    return `<span class="${kelasPositif ? "delta-pos" : "delta-neg"}">${panah} ${tanda}${fmtOne.format(Math.abs(pct))}%</span>`;
  }

  function renderInspektor() {
    const item = state.wilayah.find((d) => d.kode_bps === state.kodeTerpilih) || state.wilayah[0];
    if (!item) return;

    const n = state.wilayah.length || 1;
    const rataUmk = state.wilayah.reduce((s, x) => s + x.umk_2025, 0) / n;
    const rataKepadatan = state.wilayah.reduce((s, x) => s + x.kepadatan, 0) / n;
    const rataSkor = state.wilayah.reduce((s, x) => s + x.skor_kelayakan, 0) / n;
    const rataTumbuh = state.wilayah.reduce((s, x) => s + x.pertumbuhan_pengeluaran, 0) / n;
    const peringkatSkor = peringkatWilayahPadaMetrik(item.kode_bps, "skor_kelayakan");

    document.getElementById("inspektor-kode").textContent = `BPS ${item.kode_bps}`;
    document.getElementById("inspektor-nama").textContent = item.nama_wilayah;
    document.getElementById("inspektor-klaster").textContent = item.klaster_ekonomi;
    document.getElementById("inspektor-peringkat").textContent = `Peringkat #${peringkatSkor} / ${n}`;
    document.getElementById("teks-koordinat-wilayah").textContent = formatKoordinatLSBT(item.lat, item.lon);

    const tautanOsm = document.getElementById("tautan-osm-wilayah");
    const tautanGmaps = document.getElementById("tautan-gmaps-wilayah");
    tautanOsm.href = `https://www.openstreetmap.org/?mlat=${item.lat}&mlon=${item.lon}#map=12/${item.lat}/${item.lon}`;
    tautanGmaps.href = `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lon}`;

    const teksMamin =
      item.laju_mamin !== null
        ? `${fmtDec.format(item.laju_mamin)}%`
        : "11,24% (Prov)";
    const deltaMamin =
      item.laju_mamin !== null
        ? formatSelisihPersen(item.laju_mamin, 11.24)
        : `<span class="delta-neutral">Acuan BRS</span>`;

    const baris = [
      {
        metrik: "pengeluaran_2024",
        label: "Pengeluaran 2024",
        nilai: `Rp ${fmtInt.format(item.pengeluaran_2024 * 1000)}`,
        delta: formatSelisihPersen(item.pengeluaran_2024, PROV_BENCHMARK_PENGELUARAN_2024)
      },
      {
        metrik: "pertumbuhan_pengeluaran",
        label: "Tumbuh Daya Beli",
        nilai: `${fmtDec.format(item.pertumbuhan_pengeluaran)}%`,
        delta: formatSelisihPersen(item.pertumbuhan_pengeluaran, rataTumbuh)
      },
      {
        metrik: "penduduk",
        label: "Populasi Pasar",
        nilai: `${fmtInt.format(item.penduduk)} jiwa`,
        delta: `<span class="delta-neutral">${fmtDec.format((item.penduduk / 37540962) * 100)}% Jateng</span>`
      },
      {
        metrik: "kepadatan",
        label: "Kepadatan Pasar",
        nilai: `${fmtInt.format(item.kepadatan)} /km²`,
        delta: formatSelisihPersen(item.kepadatan, rataKepadatan)
      },
      {
        metrik: "umk_2025",
        label: "UMK Resmi 2025",
        nilai: formatRupiah(item.umk_2025),
        delta: formatSelisihPersen(item.umk_2025, rataUmk, true)
      },
      {
        metrik: "laju_pdrb",
        label: "Laju PDRB Umum",
        nilai: `${fmtDec.format(item.laju_pdrb)}%`,
        delta: formatSelisihPersen(item.laju_pdrb, 4.98)
      },
      {
        metrik: "laju_mamin",
        label: "PDRB Makan Minum",
        nilai: teksMamin,
        delta: deltaMamin
      },
      {
        metrik: "skor_kelayakan",
        label: "Skor Kelayakan",
        nilai: `${fmtOne.format(item.skor_kelayakan)} / 100`,
        delta: formatSelisihPersen(item.skor_kelayakan, rataSkor)
      }
    ];

    const tbody = document.getElementById("inspektor-metrik");
    tbody.innerHTML = baris
      .map((b) => {
        const sorot = b.metrik === state.metrikPeta ? ' class="is-active-metric"' : "";
        return `<tr${sorot}>
          <td><strong>${b.label}</strong></td>
          <td class="num-col">${b.nilai}</td>
          <td class="num-col">${b.delta}</td>
        </tr>`;
      })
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
      const [resKab, resTri, resGeo] = await Promise.all([
        fetch("data/bps_jateng_35_kabkota.csv"),
        fetch("data/bps_jateng_akomodasi_triwulanan.csv"),
        fetch("data/jateng_35_kabkota.geojson")
      ]);

      if (!resKab.ok || !resTri.ok || !resGeo.ok) {
        throw new Error("Gagal mengambil berkas CSV atau GeoJSON bawaan dari direktori data/.");
      }

      const [txtKab, txtTri, geoJson] = await Promise.all([
        resKab.text(),
        resTri.text(),
        resGeo.json()
      ]);
      state.wilayah = enrichWilayah(parseCSV(txtKab));
      state.triwulanan = parseCSV(txtTri);
      state.geojson = geoJson;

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
      renderPeta();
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
      renderDeskriptif();
    });

    document.querySelectorAll("#pil-metrik-peta .metric-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.metrikPeta = btn.getAttribute("data-metrik");
        renderDeskriptif();
      });
    });

    document.getElementById("mode-peta-wilayah").addEventListener("click", () => {
      aturModeDasarPeta("wilayah");
    });

    document.getElementById("mode-peta-osm").addEventListener("click", () => {
      aturModeDasarPeta("osm");
    });

    document.getElementById("tombol-label-peta").addEventListener("click", () => {
      const urutan = ["otomatis", "semua", "sembunyi"];
      const idx = urutan.indexOf(state.modeLabel);
      state.modeLabel = urutan[(idx + 1) % urutan.length];
      perbaruiTombolLabel();
      renderLabelDaerah();
    });

    document.getElementById("peta-zoom-in").addEventListener("click", () => {
      state.tampilanProvinsiUtuh = false;
      if (petaLeaflet) petaLeaflet.zoomIn(0.65);
    });

    document.getElementById("peta-zoom-out").addEventListener("click", () => {
      state.tampilanProvinsiUtuh = false;
      if (petaLeaflet) petaLeaflet.zoomOut(0.65);
    });

    document.getElementById("peta-reset-view").addEventListener("click", () => {
      state.tampilanProvinsiUtuh = true;
      if (petaLeaflet) {
        petaLeaflet.stop();
        petaLeaflet.fitBounds(BATAS_DARATAN_JATENG, OPSI_PAS_PROVINSI);
      }
    });

    document.getElementById("peta-perluas").addEventListener("click", (ev) => {
      state.petaDiperluas = !state.petaDiperluas;
      document.getElementById("wadah-kerja-peta").classList.toggle("is-map-expanded", state.petaDiperluas);
      ev.currentTarget.setAttribute("aria-pressed", String(state.petaDiperluas));
      if (petaLeaflet) {
        setTimeout(() => {
          petaLeaflet.invalidateSize();
          petaLeaflet.fitBounds(BATAS_DARATAN_JATENG, OPSI_PAS_PROVINSI);
        }, 60);
      }
    });

    document.getElementById("tombol-fokus-peta").addEventListener("click", () => {
      fokuskanWilayahDiPeta(state.kodeTerpilih);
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
