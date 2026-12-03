-- 1. Analitik Deskriptif: Peringkat daya beli, kepadatan pasar, UMK 2025, dan pertumbuhan ekonomi 35 Kab/Kota.
SELECT
    kode_bps,
    nama_wilayah,
    klaster_ekonomi,
    pengeluaran_per_kapita_2024_ribu_rp,
    indeks_pengeluaran_jateng,
    jumlah_penduduk_2023_jiwa,
    kepadatan_jiwa_per_km2,
    umk_2025_rp,
    laju_pdrb_2023_persen
FROM v_analitik_wilayah
ORDER BY pengeluaran_per_kapita_2024_ribu_rp DESC;

-- 2. Analitik Diagnostik: Perbandingan faktor pemicu daya beli dan beban upah antar-klaster ekonomi wilayah.
SELECT
    klaster_ekonomi,
    COUNT(*) AS jumlah_wilayah,
    ROUND(AVG(pengeluaran_per_kapita_2024_ribu_rp), 1) AS rata_pengeluaran_ribu_rp,
    ROUND(AVG(pertumbuhan_pengeluaran_persen), 2) AS rata_tumbuh_daya_beli_persen,
    ROUND(AVG(umk_2025_rp), 0) AS rata_umk_2025_rp,
    ROUND(AVG(kepadatan_jiwa_per_km2), 1) AS rata_kepadatan_km2,
    ROUND(AVG(laju_pdrb_2023_persen), 2) AS rata_laju_pdrb_persen
FROM v_analitik_wilayah
GROUP BY klaster_ekonomi
ORDER BY rata_pengeluaran_ribu_rp DESC;

-- 3. Analitik Prediktif: Estimasi pengeluaran per kapita 12 bulan ke depan berdasarkan laju riil 2023-2024 dan PDRB.
SELECT
    kode_bps,
    nama_wilayah,
    pengeluaran_per_kapita_2024_ribu_rp AS daya_beli_2024_ribu_rp,
    pertumbuhan_pengeluaran_persen,
    laju_pdrb_2023_persen,
    ROUND(
        pengeluaran_per_kapita_2024_ribu_rp * (
            1.0 + ((0.6 * pertumbuhan_pengeluaran_persen + 0.4 * laju_pdrb_2023_persen) / 100.0)
        ),
        1
    ) AS proyeksi_daya_beli_12bln_ribu_rp
FROM v_analitik_wilayah
ORDER BY proyeksi_daya_beli_12bln_ribu_rp DESC;

-- 4. Analitik Preskriptif: Simulasi 3 wilayah paling layak dan batas sewa tahunan aman untuk skenario gerai F&B.
WITH parameter_input AS (
    SELECT
        90000000.0 AS anggaran_sewa_tahunan_rp,
        22000.0 AS harga_jual_rp,
        0.18 AS target_margin,
        4 AS jumlah_staf,
        0.38 AS rasio_hpp
),
estimasi_unit AS (
    SELECT
        v.kode_bps,
        v.nama_wilayah,
        v.klaster_ekonomi,
        v.umk_2025_rp,
        p.anggaran_sewa_tahunan_rp,
        -- Daily volume scales with regional purchasing power index, log-adjusted density, and GDP growth.
        ROUND(
            145.0
            * (v.pengeluaran_per_kapita_2024_ribu_rp / 12276.0)
            * (0.78 + 0.22 * MIN(2.2, v.kepadatan_jiwa_per_km2 / 1500.0))
            * (1.0 + (v.laju_pdrb_2023_persen - 4.98) * 0.03),
            0
        ) AS est_porsi_harian,
        p.harga_jual_rp,
        p.target_margin,
        p.jumlah_staf,
        p.rasio_hpp
    FROM v_analitik_wilayah v
    CROSS JOIN parameter_input p
),
evaluasi_finansial AS (
    SELECT
        kode_bps,
        nama_wilayah,
        klaster_ekonomi,
        est_porsi_harian,
        (est_porsi_harian * 30.0 * 12.0 * harga_jual_rp) AS omzet_tahunan_rp,
        (jumlah_staf * umk_2025_rp * 12.0) AS beban_gaji_tahunan_rp,
        anggaran_sewa_tahunan_rp,
        -- Max safe annual rent leaves room for COGS, staff wages, 8% utilities/ops, and target net margin.
        ROUND(
            (est_porsi_harian * 30.0 * 12.0 * harga_jual_rp) * (1.0 - rasio_hpp - 0.08 - target_margin)
            - (jumlah_staf * umk_2025_rp * 12.0),
            0
        ) AS batas_sewa_aman_maks_rp
    FROM estimasi_unit
)
SELECT
    kode_bps,
    nama_wilayah,
    klaster_ekonomi,
    est_porsi_harian,
    ROUND(omzet_tahunan_rp, 0) AS omzet_tahunan_rp,
    ROUND(beban_gaji_tahunan_rp, 0) AS beban_gaji_tahunan_rp,
    batas_sewa_aman_maks_rp
FROM evaluasi_finansial
WHERE batas_sewa_aman_maks_rp >= anggaran_sewa_tahunan_rp
ORDER BY (batas_sewa_aman_maks_rp - anggaran_sewa_tahunan_rp) DESC
LIMIT 3;
