# DESIGN.md: LokaSite (Intelijen Lokasi & Ekspansi Ritel F&B Jawa Tengah)

Reading this as: B2B retail location intelligence workbench and academic data dossier for F&B SMEs and franchise operators in Central Java, in a warm cartographic-editorial print style inspired by Lab Sains Data FEB UNDIP, dial ENERGY 2 / RHYTHM 3 / MOTION 1.

Dial: ENERGY 2 / RHYTHM 3 / MOTION 1

## 1. Identitas & Karakter Produk
- **Nama Produk**: LokaSite
- **Bentuk Logo**: Teks tipografis murni `LokaSite` dalam huruf tebal bersudut tegas dengan penanda sub-label `JATENG 35 KAB/KOTA`, tanpa ikon dekoratif generik (sesuai konfirmasi pengguna dan R-23).
- **Kepribadian Visual**: Editorial riset ekonomi daerah yang hangat, terstruktur seperti lembaran peta statistik dan dek materi Lab Sains Data FEB UNDIP. Mengutamakan keterbacaan tabel angka, batas kotak tegas (`2px solid`), dan bayangan geser keras (*hard offset shadow*) hanya pada panel keputusan utama.

## 2. Palet Warna & Bukti Kontras WCAG AA (R-25, R-29, R-34)
Palet dibatasi ketat pada netral kertas/tinta, 1 warna inti struktural data (Biru Tua), dan 1 warna aksen keputusan (Merah Bata). Seluruh pasangan warna telah diuji menggunakan `contrast-check.py`:

### Mode Terang (Default: Kertas Editorial)
- **Latar Halaman (`--bg-page`)**: `#F2EFE9` (Krem Kertas Hangat)
- **Permukaan Panel (`--bg-surface`)**: `#FBF9F5` (Gading Bersih)
- **Teks Utama & Garis Tegas (`--ink-primary`)**: `#171614` (rasio `15.76:1` di atas `#F2EFE9`, LULUS AAA)
- **Teks Sekunder (`--ink-muted`)**: `#4A4640` (rasio `8.16:1` di atas `#F2EFE9` dan `8.91:1` di atas `#FBF9F5`, LULUS AAA)
- **Warna Inti Data (`--color-data`)**: `#18436E` Biru Tua Struktural (teks putih `#FFFFFF` di atas `#18436E` = `10.16:1`; `#18436E` di atas `#FBF9F5` = `9.66:1`, LULUS AAA)
- **Aksen Tunggal Keputusan (`--color-accent`)**: `#B32D1B` Merah Bata (teks putih `#FFFFFF` di atas `#B32D1B` = `6.35:1`; `#B32D1B` di atas `#FBF9F5` = `6.04:1`, LULUS AA)

### Mode Gelap (Malam Kontras)
- **Latar Halaman (`--bg-page`)**: `#141413`
- **Permukaan Panel (`--bg-surface`)**: `#1E1E1C`
- **Teks Utama (`--ink-primary`)**: `#F2EFE9` (rasio `16.06:1` di atas `#141413`, LULUS AAA)
- **Teks Sekunder (`--ink-muted`)**: `#C4BEB4` (rasio `9.04:1` di atas `#1E1E1C`, LULUS AAA)
- **Warna Inti Data (`--color-data`)**: `#7AB6F0` (rasio `7.77:1` di atas `#1E1E1C`, LULUS AAA)
- **Aksen Tunggal Keputusan (`--color-accent`)**: `#F07B67` (teks gelap `#141413` di atas `#F07B67` = `6.79:1`, LULUS AA)

## 3. Tipografi & Skala Responsif (R-03, R-06)
- **Judul & Angka Utama**: `Plus Jakarta Sans` (fallback ke sistem geometris `ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif`) karena dirancang dengan proporsi huruf Indonesia yang lugas dan mudah dibaca pada kepadatan tabel tinggi.
- **Data Numerik & Kode Wilayah**: `tabular-nums` diaktifkan pada seluruh sel tabel, metrik rupiah, dan hasil regresi agar digit satuan sejajar vertikal saat dibandingkan antar-kabupaten.
- **Skala Cair (`clamp()`)**: Ukuran huruf menyesuaikan lebar layar secara mulus dari ponsel (`375px`), tablet (`768px`), hingga desktop (`1280px+`) tanpa memotong teks pada pembesaran `200%`.

## 4. Tiga Dial Liveliness (Part 3)
- **ENERGY 2 (Balanced)**: Kontras tipografi judul yang tegas dan blok header berwarna penuh seperti dek Lab Sains Data FEB UNDIP, tanpa efek pendaran atau animasi berlebihan.
- **RHYTHM 3 (Varied)**: Setiap bagian memakai komposisi berbeda sesuai fungsi analitiknya:
  1. Hero dua kolom asimetris (narasi masalah ekspansi F&B di kiri, tolok ukur makro Provinsi Jawa Tengah di kanan).
  2. Deskriptif berupa kanvas peta interaktif batas administratif nyata 35 Kab/Kota Jawa Tengah (GeoJSON choropleth + sakelar OpenStreetMap, label nama seluruh daerah, pil indikator cepat, dan kontrol perbesaran) berdampingan dengan panel inspeksi komparatif terhadap rata-rata Jawa Tengah, diikuti tabel penyaringan penuh.
  3. Diagnostik memadukan matriks perbandingan 4 klaster wilayah dengan panel perhitungan regresi OLS nyata serta grafik musiman triwulanan BRS BPS.
  4. Prediktif berupa meja kerja proyeksi 12 bulan (kontrol parameter operasional di atas grafik batang arus kas bulanan dan rincian tabel).
  5. Preskriptif berupa formulir simulator sewa & margin di sisi kiri yang menghasilkan peringkat 3 wilayah paling layak beserta batas maksimal sewa aman di sisi kanan.
  6. Pusat Data & Skema SQL berupa panel unduh/unggah CSV resmi dan dokumentasi tabel basis data.
- **MOTION 1 (Calm / Hover & Focus States Only)**: Transisi hanya pada perubahan status hover, tekan, fokus keyboard, dan pembukaan laci menu ponsel; menghormati `prefers-reduced-motion: reduce`.

## 5. Alasan Satu Baris untuk Setiap Keputusan Utama (R-31)
- **Mengapa warna krem kertas `#F2EFE9`, biru tua `#18436E`, dan aksen merah bata `#B32D1B`?** Menyelaraskan identitas visual langsung dengan dek proyek Lab Sains Data FEB UNDIP sekaligus menjaga rasio kontras di atas 6:1 untuk pembacaan angka lama.
- **Mengapa sudut tegas (`2px` radius) dan garis tepi `2px solid` dengan bayangan geser keras hanya pada panel utama?** Membedakan hirarki panel interaktif utama (simulator dan peta) dari tabel pendukung tanpa membuat seluruh halaman tampak melayang.
- **Mengapa memakai font `Plus Jakarta Sans` dengan `font-variant-numeric: tabular-nums`?** Memastikan keterbacaan istilah bahasa Indonesia pada layar kecil sekaligus menjaga kesejajaran desimal angka Rupiah dan persentase PDRB.
- **Mengapa jarak antar-bagian dipisahkan garis pembatas struktural dan skala ruang yang berbeda antara ponsel dan desktop?** Mengelompokkan empat tahap kematangan analitik sebagai bab kerja yang jelas tanpa menyisakan ruang kosong berlebihan di layar ponsel.
- **Mengapa kartu hanya dipakai pada pembanding klaster dan hasil 3 rekomendasi teratas, sementara data 35 wilayah disajikan sebagai tabel dan peta?** Memudahkan pemindaian 35 kabupaten/kota secara serentak dibanding menumpuk 35 kartu seragam.
- **Mengapa memakai peta batas administratif GeoJSON 35 Kab/Kota dengan opsi lapisan OpenStreetMap dan grafik SVG terukur tanpa ilustrasi dekoratif?** Setiap poligon, titik pusat daerah, dan label nama wilayah langsung merepresentasikan batas spasial serta besaran angka resmi BPS Jawa Tengah, sekaligus memberi keleluasaan menelusuri jaringan jalan melalui OpenStreetMap.
