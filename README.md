# LokaSite: Intelijen Lokasi & Ekspansi Ritel F&B Jawa Tengah

**Program Studi Bisnis Digital, Fakultas Ekonomika dan Bisnis, Universitas Diponegoro (Lab Sains Data)**  
**Tugas Proyek: Sistem Database Empat Jenis Analitik**

Banyak pelaku UMKM makanan-minuman (F&B) serta pengelola waralaba gagal saat membuka cabang baru karena memilih kota atau kabupaten hanya berdasarkan intuisi keramaian sesaat. LokaSite mengubah indikator makro resmi tingkat kabupaten/kota di Provinsi Jawa Tengah (35 wilayah administratif: 29 kabupaten dan 6 kota) menjadi sistem pendukung keputusan ekspansi dari pemetaan pasar hingga simulasi plafon biaya sewa tahunan yang aman.

---

## 1. Paket Dasar & Keputusan Bisnis Utama (Tugas Kecil 1)

### Masalah Bisnis yang Diselesaikan
Pembukaan gerai baru mengikat modal tetap terbesar pada sewa ruko tahunan dan gaji karyawan bulanan yang wajib mengikuti Upah Minimum Kabupaten/Kota (UMK). Wilayah dengan UMK tinggi belum tentu menghasilkan margin bersih tertinggi apabila kepadatan konsumen dan daya beli riil per kapita tidak sebanding dengan lonjakan biaya operasional.

### Keputusan yang Didukung Sistem
1. **Seleksi Wilayah Ekspansi**: Memilih 3 kabupaten/kota paling layak di Jawa Tengah sesuai struktur harga produk, jumlah staf operasional, dan anggaran sewa tahunan UMKM.
2. **Penetapan Plafon Negosiasi Sewa**: Menentukan **batas maksimal biaya sewa tahunan yang aman** di tiap wilayah agar target margin bersih tetap terjaga setelah membayar HPP, biaya operasional, dan gaji staf sesuai UMK 2025 resmi.
3. **Penjadwalan Kas & Persediaan Musiman**: Mengantisipasi puncak permintaan tahunan pada periode Ramadan, arus mudik Idulfitri, dan libur akhir tahun berdasarkan pola triwulanan sektor makan-minum.

---

## 2. Empat Sumber Data Utama Resmi

Seluruh angka dasar pada basis data dan dasbor LokaSite bersumber dari publikasi resmi Badan Pusat Statistik (BPS), Pemerintah Provinsi Jawa Tengah, dan Satu Data Indonesia (tersedia langsung dalam folder `data/`):

| Variabel Bisnis | Kegunaan di Dasbor | Sumber Data Resmi (Unduh Excel/CSV) |
| :--- | :--- | :--- |
| **Pengeluaran per Kapita** | Mengukur daya beli riil warga per kabupaten/kota (seri 2023 dan 2024 dalam ribu Rp/orang/tahun metode PPP) | [Pengeluaran per Kapita Disesuaikan (BPS RI)](https://www.bps.go.id/id/statistics-table?subject=519) & [Pengeluaran per Kapita Kab/Kota (BPS Jateng)](https://jateng.bps.go.id/) |
| **Jumlah Penduduk & Luas Wilayah** | Mengukur ukuran pasar (*market size* 37.540.962 jiwa) dan kepadatan target konsumen per km² | [Jumlah Penduduk Menurut Kab/Kota di Jawa Tengah (BPS Jateng)](https://jateng.bps.go.id/) |
| **UMK (Upah Minimum)** | Estimasi biaya gaji staf cabang & daya beli pekerja formal (seri UMK 2024 dan UMK 2025 SK Gubernur Jateng No. 561/45 Tahun 2024) | [Upah Minimum Kabupaten/Kota di Jawa Tengah (BPS Jateng / Pemprov Jateng)](https://jateng.bps.go.id/) |
| **PDRB Lapangan Usaha** | Melihat pertumbuhan ekonomi daerah (ADHK 2010) & tren triwulanan sektor Penyediaan Akomodasi dan Makan Minum | [Distribusi & Laju PDRB Menurut Lapangan Usaha per Kab/Kota (Satu Data Indonesia / BRS BPS Jateng)](https://data.go.id/) |

### Berkas Data Siap Pakai di Repositori Ini
- `data/bps_jateng_35_kabkota.csv`: Matriks lengkap 35 Kabupaten/Kota di Jawa Tengah (kode BPS, koordinat geografis ibu kota, pengeluaran per kapita 2023-2024, populasi, luas km², UMK 2024-2025, laju PDRB).
- `data/bps_jateng_akomodasi_triwulanan.csv`: Seri pertumbuhan triwulanan sektor Penyediaan Akomodasi dan Makan Minum terhadap PDRB umum Jawa Tengah (BRS BPS Jawa Tengah 2023-2024).
- `data/jateng_35_kabkota.geojson`: Batas administratif poligon seluruh 35 Kabupaten/Kota di Provinsi Jawa Tengah beserta titik label nama daerah untuk pemetaan choropleth dan lapisan OpenStreetMap.
- `data/lokasite.db`: Basis data relasional SQLite yang dibangun otomatis dari skema SQL dan kedua berkas CSV di atas.

---

## 3. Empat Jenis Analitik yang Diterapkan

1. **Analitik Deskriptif (*Apa yang terjadi?*)**
   - Peta batas administratif interaktif 35 Kabupaten/Kota Jawa Tengah berbasis GeoJSON & Leaflet dengan dua mode tampilan (**Peta Wilayah** choropleth dan **OpenStreetMap**), label nama seluruh kabupaten/kota, pil pemilih indikator cepat, kontrol zoom/fokus wilayah, serta perbandingan selisih indikator terhadap rata-rata Jawa Tengah.
   - Tabel pemeringkatan lengkap 35 wilayah beserta indeks daya beli relatif terhadap rata-rata Provinsi Jawa Tengah (`Rp 12.276.000/orang/tahun = 100`).
2. **Analitik Diagnostik (*Mengapa hal itu terjadi?*)**
   - Perbandingan struktural 4 klaster wilayah (`Metropolitan & Kampus`, `Koridor Industri & Manufaktur`, `Penyangga & Wisata/Kuliner`, serta `Agropolitan & Pasar Rakyat`).
   - Estimasi **Regresi OLS Berganda cara deviasi** (`Y = Pengeluaran per Kapita 2024` atas `X1 = UMK 2025` dan `X2 = Kepadatan Penduduk`) untuk menguji faktor pemicu daya beli di luar besaran upah minimum semata.
   - Analisis pola musiman belanja makan-minum tahunan dari rilis triwulanan BRS BPS Jawa Tengah.
3. **Analitik Prediktif (*Apa yang akan terjadi 12 bulan ke depan?*)**
   - Estimasi pertumbuhan permintaan tahunan tiap kabupaten/kota dari kombinasi tren riil pengeluaran per kapita (2023 ke 2024) dan laju PDRB daerah.
   - Proyeksi volume porsi terjual dan **arus kas bersih bulanan selama 12 bulan** yang memperhitungkan fluktuasi musiman bulanan, HPP bahan baku, biaya operasional, sewa bulanan, dan gaji staf UMK 2025 setempat.
4. **Analitik Preskriptif (*Keputusan apa yang harus diambil?*)**
   - Simulator buka cabang interaktif: pengguna memasukkan anggaran sewa tahunan, harga jual rata-rata produk, target margin bersih, jumlah staf, dan rasio HPP.
   - Sistem mengevaluasi seluruh 35 Kabupaten/Kota secara serentak lalu mengurutkan **3 wilayah paling layak** beserta nominal **batas maksimal biaya sewa tahunan yang aman** dan titik impas harian (*break-even* porsi/hari).

---

## 4. Arsitektur Basis Data Relasional

```mermaid
erDiagram
    WILAYAH_KABKOTA ||--|| INDIKATOR_MAKRO_WILAYAH : "memiliki indikator"
    WILAYAH_KABKOTA {
        TEXT kode_bps PK
        TEXT nama_wilayah
        TEXT tipe_wilayah
        TEXT klaster_ekonomi
        REAL lat
        REAL lon
        REAL luas_wilayah_km2
    }
    INDIKATOR_MAKRO_WILAYAH {
        INTEGER id_indikator PK
        TEXT kode_bps FK
        REAL pengeluaran_per_kapita_2023_ribu_rp
        REAL pengeluaran_per_kapita_2024_ribu_rp
        INTEGER jumlah_penduduk_2023_jiwa
        REAL umk_2024_rp
        REAL umk_2025_rp
        REAL laju_pdrb_2023_persen
        REAL laju_pdrb_akomodasi_mamin_2023_persen
    }
    PDRB_AKOMODASI_TRIWULANAN {
        TEXT periode PK
        INTEGER tahun
        INTEGER triwulan
        TEXT basis_perbandingan
        REAL pertumbuhan_akomodasi_mamin_persen
        REAL pertumbuhan_ekonomi_jateng_persen
        TEXT faktor_musiman_utama
        TEXT sumber_resmi
    }
    SKENARIO_SIMULASI_CABANG {
        INTEGER id_skenario PK
        TEXT nama_skenario
        REAL anggaran_sewa_tahunan_rp
        REAL harga_jual_rata_rp
        REAL target_margin_persen
        INTEGER jumlah_staf
        REAL rasio_hpp_persen
        TEXT dibuat_pada
    }
```

---

## 5. Cara Menjalankan di Lokal & Membangun Ulang Database

### Membangun Ulang SQLite & Menjalankan Kueri SQL 4 Analitik
```bash
python3 scripts/build_db.py
sqlite3 -header -column data/lokasite.db < sql/queries_4_analitik.sql
```

### Menjalankan Aplikasi Web LokaSite secara Lokal
```bash
python3 -m http.server 8080
```
Lalu buka `http://localhost:8080` di peramban. Aplikasi juga siap ditayangkan langsung melalui **GitHub Pages** dari cabang utama tanpa konfigurasi tambahan.
