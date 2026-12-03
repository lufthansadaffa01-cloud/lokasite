import csv
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "data" / "lokasite.db"
SCHEMA_PATH = ROOT / "sql" / "schema.sql"
KABKOTA_CSV = ROOT / "data" / "bps_jateng_35_kabkota.csv"
TRIWULANAN_CSV = ROOT / "data" / "bps_jateng_akomodasi_triwulanan.csv"


def parse_optional_float(raw: str):
    cleaned = raw.strip()
    return float(cleaned) if cleaned else None


def build_database() -> None:
    if DB_PATH.exists():
        DB_PATH.unlink()

    conn = sqlite3.connect(DB_PATH)
    try:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))

        with KABKOTA_CSV.open(encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f):
                conn.execute(
                    """
                    INSERT INTO wilayah_kabkota (
                        kode_bps, nama_wilayah, tipe_wilayah, klaster_ekonomi, lat, lon, luas_wilayah_km2
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row["kode_bps"],
                        row["nama_wilayah"],
                        row["tipe_wilayah"],
                        row["klaster_ekonomi"],
                        float(row["lat"]),
                        float(row["lon"]),
                        float(row["luas_wilayah_km2"]),
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO indikator_makro_wilayah (
                        kode_bps,
                        pengeluaran_per_kapita_2023_ribu_rp,
                        pengeluaran_per_kapita_2024_ribu_rp,
                        jumlah_penduduk_2023_jiwa,
                        umk_2024_rp,
                        umk_2025_rp,
                        laju_pdrb_2023_persen,
                        laju_pdrb_akomodasi_mamin_2023_persen
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row["kode_bps"],
                        float(row["pengeluaran_per_kapita_2023_ribu_rp"]),
                        float(row["pengeluaran_per_kapita_2024_ribu_rp"]),
                        int(row["jumlah_penduduk_2023_jiwa"]),
                        float(row["umk_2024_rp"]),
                        float(row["umk_2025_rp"]),
                        float(row["laju_pdrb_2023_persen"]),
                        parse_optional_float(row["laju_pdrb_akomodasi_mamin_2023_persen"]),
                    ),
                )

        with TRIWULANAN_CSV.open(encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f):
                conn.execute(
                    """
                    INSERT INTO pdrb_akomodasi_triwulanan (
                        periode, tahun, triwulan, basis_perbandingan,
                        pertumbuhan_akomodasi_mamin_persen, pertumbuhan_ekonomi_jateng_persen,
                        faktor_musiman_utama, sumber_resmi
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row["periode"],
                        int(row["tahun"]),
                        int(row["triwulan"]),
                        row["basis_perbandingan"],
                        parse_optional_float(row["pertumbuhan_akomodasi_mamin_persen"]),
                        float(row["pertumbuhan_ekonomi_jateng_persen"]),
                        row["faktor_musiman_utama"],
                        row["sumber_resmi"],
                    ),
                )

        conn.execute(
            """
            INSERT INTO skenario_simulasi_cabang (
                nama_skenario, anggaran_sewa_tahunan_rp, harga_jual_rata_rp,
                target_margin_persen, jumlah_staf, rasio_hpp_persen
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            ("Kedai Kopi & Kudapan Standar", 90000000.0, 22000.0, 18.0, 4, 38.0),
        )

        conn.commit()

        total_wilayah, total_penduduk = conn.execute(
            "SELECT COUNT(*), SUM(jumlah_penduduk_2023_jiwa) FROM v_analitik_wilayah"
        ).fetchone()
        print(f"Built {DB_PATH.name}: {total_wilayah} wilayah, total penduduk = {total_penduduk:,} jiwa")
    finally:
        conn.close()


if __name__ == "__main__":
    build_database()
