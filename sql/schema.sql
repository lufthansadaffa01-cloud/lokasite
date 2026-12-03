PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS wilayah_kabkota (
    kode_bps TEXT PRIMARY KEY CHECK (length(kode_bps) = 4),
    nama_wilayah TEXT NOT NULL UNIQUE,
    tipe_wilayah TEXT NOT NULL CHECK (tipe_wilayah IN ('Kabupaten', 'Kota')),
    klaster_ekonomi TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    luas_wilayah_km2 REAL NOT NULL CHECK (luas_wilayah_km2 > 0)
);

CREATE TABLE IF NOT EXISTS indikator_makro_wilayah (
    id_indikator INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_bps TEXT NOT NULL REFERENCES wilayah_kabkota(kode_bps) ON DELETE CASCADE,
    pengeluaran_per_kapita_2023_ribu_rp REAL NOT NULL CHECK (pengeluaran_per_kapita_2023_ribu_rp > 0),
    pengeluaran_per_kapita_2024_ribu_rp REAL NOT NULL CHECK (pengeluaran_per_kapita_2024_ribu_rp > 0),
    jumlah_penduduk_2023_jiwa INTEGER NOT NULL CHECK (jumlah_penduduk_2023_jiwa > 0),
    umk_2024_rp REAL NOT NULL CHECK (umk_2024_rp > 0),
    umk_2025_rp REAL NOT NULL CHECK (umk_2025_rp > 0),
    laju_pdrb_2023_persen REAL NOT NULL,
    -- Nullable when BPS county-level sectoral BRS is not published openly in summary releases.
    laju_pdrb_akomodasi_mamin_2023_persen REAL,
    UNIQUE (kode_bps)
);

CREATE TABLE IF NOT EXISTS pdrb_akomodasi_triwulanan (
    periode TEXT PRIMARY KEY,
    tahun INTEGER NOT NULL CHECK (tahun >= 2020),
    triwulan INTEGER NOT NULL CHECK (triwulan BETWEEN 1 AND 4),
    basis_perbandingan TEXT NOT NULL,
    pertumbuhan_akomodasi_mamin_persen REAL,
    pertumbuhan_ekonomi_jateng_persen REAL NOT NULL,
    faktor_musiman_utama TEXT NOT NULL,
    sumber_resmi TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS skenario_simulasi_cabang (
    id_skenario INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_skenario TEXT NOT NULL,
    anggaran_sewa_tahunan_rp REAL NOT NULL CHECK (anggaran_sewa_tahunan_rp >= 0),
    harga_jual_rata_rp REAL NOT NULL CHECK (harga_jual_rata_rp > 0),
    target_margin_persen REAL NOT NULL CHECK (target_margin_persen > 0 AND target_margin_persen < 90),
    jumlah_staf INTEGER NOT NULL CHECK (jumlah_staf >= 1),
    rasio_hpp_persen REAL NOT NULL CHECK (rasio_hpp_persen > 0 AND rasio_hpp_persen < 90),
    dibuat_pada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Precomputes derived ratios against Central Java provincial benchmarks (12,276 thousand IDR PPP).
CREATE VIEW IF NOT EXISTS v_analitik_wilayah AS
SELECT
    w.kode_bps,
    w.nama_wilayah,
    w.tipe_wilayah,
    w.klaster_ekonomi,
    w.lat,
    w.lon,
    w.luas_wilayah_km2,
    m.jumlah_penduduk_2023_jiwa,
    ROUND(m.jumlah_penduduk_2023_jiwa / w.luas_wilayah_km2, 2) AS kepadatan_jiwa_per_km2,
    m.pengeluaran_per_kapita_2023_ribu_rp,
    m.pengeluaran_per_kapita_2024_ribu_rp,
    ROUND(((m.pengeluaran_per_kapita_2024_ribu_rp - m.pengeluaran_per_kapita_2023_ribu_rp)
        / m.pengeluaran_per_kapita_2023_ribu_rp) * 100.0, 2) AS pertumbuhan_pengeluaran_persen,
    ROUND((m.pengeluaran_per_kapita_2024_ribu_rp / 12276.0) * 100.0, 2) AS indeks_pengeluaran_jateng,
    m.umk_2024_rp,
    m.umk_2025_rp,
    ROUND(((m.umk_2025_rp - m.umk_2024_rp) / m.umk_2024_rp) * 100.0, 2) AS kenaikan_umk_persen,
    m.laju_pdrb_2023_persen,
    m.laju_pdrb_akomodasi_mamin_2023_persen
FROM wilayah_kabkota w
JOIN indikator_makro_wilayah m ON m.kode_bps = w.kode_bps;
