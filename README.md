<div align="center">

# Trakarta

**Peta Interaktif & Simulasi Jadwal Kereta Jabodetabek (KRL Commuter Line, MRT Jakarta & LRT)**

[![Live Demo](https://img.shields.io/badge/Buka_Aplikasi-trakarta.pages.dev-1C6FD4?style=for-the-badge)](https://trakarta.pages.dev)
[![Android APK](https://img.shields.io/badge/Unduh_APK-Android_8%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/kabouls/trakarta/releases/latest/download/Trakarta-v1.0.0-android.apk)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MapLibre GL](https://img.shields.io/badge/MapLibre_GL-WebGL-396CB2?style=for-the-badge)](https://maplibre.org/)
[![PWA Ready](https://img.shields.io/badge/PWA-Offline_Ready-178A4B?style=for-the-badge)](https://trakarta.pages.dev)

**🇮🇩 Bahasa Indonesia** · [🇬🇧 English](./README.en.md)

<br />

<a href="https://trakarta.pages.dev">
  <img src="./public/og-preview.png" alt="Pratinjau Peta Trakarta KRL Jabodetabek" width="840" />
</a>

</div>

---

> [!IMPORTANT]
> **Bukan Pelacakan Live / GPS — Bukan Aplikasi Resmi Operator**
>
> Trakarta adalah proyek independen untuk jaringan rel Jabodetabek (KRL Commuter Line, MRT Jakarta, dan ekspansi LRT). Posisi kereta di peta merupakan **estimasi simulasi berdasarkan data jadwal & headway publik** (DJKA GAPEKA 2026 & referensi operator), **bukan** pelacakan GPS real-time. Jalur/peron di mode zoom mendalam bersifat **skematik/kandidat** (bukan CAD atau data operasional resmi KAI Commuter / MRT Jakarta / KAI / DJKA).

---

## Unduh Aplikasi Android (APK Sideload)

> [!NOTE]
> **Khusus Android 8.0+ (Sideload APK)** — Belum tersedia di Google Play Store dan belum ada versi aplikasi iOS. Pengguna **iPhone / iOS** tetap bisa memakai versi web di [trakarta.pages.dev](https://trakarta.pages.dev) lalu pilih **Share → Add to Home Screen** (PWA).

- **Unduh APK terbaru (`1,97 MB`):** [Trakarta-v1.0.0-android.apk](https://github.com/kabouls/trakarta/releases/latest/download/Trakarta-v1.0.0-android.apk) *(lihat semua rilis di [GitHub Releases](https://github.com/kabouls/trakarta/releases))*
- **Pembaruan otomatis:** Setelah APK terpasang sekali, pembaruan UI, peta, dan jadwal terbaru akan langsung masuk otomatis saat online (dan tetap bisa dipakai offline lewat cache).
- **Catatan pemasangan (Sideload & Keamanan):**
  - Karena ini adalah APK independen *open-source* di luar Play Store, Android akan menampilkan peringatan **"Pasang aplikasi tidak dikenal / Install unknown apps"** atau peringatan **Google Play Protect** (*developer belum terverifikasi*). Hal ini normal untuk semua aplikasi *sideload*.
  - Aplikasi hanya meminta izin **`INTERNET`** (tanpa izin lokasi/GPS, kontak, kamera, atau penyimpanan).
  - Seluruh kode sumber aplikasi bersifat terbuka di repositori ini sehingga siapa pun dapat memeriksa atau membangunnya sendiri.
- **Verifikasi Integritas & VirusTotal:**
  - **SHA-256:** `9303ab89d575deecd152f5f059f837c4d3b53501acb734ed37cfb547cf71d1fe`
  - **Laporan VirusTotal:** [Lihat hasil pindai VirusTotal ↗](https://www.virustotal.com/gui/file/9303ab89d575deecd152f5f059f837c4d3b53501acb734ed37cfb547cf71d1fe)

---

## Fitur Utama

- **Peta Vektor & Custom WebGL Layer (30–60 FPS)** — Merender jaringan rel Jabodetabek (5 lintas KRL Commuter Line, MRT Jakarta Lin Utara–Selatan layang & bawah tanah, serta ekspansi LRT) dan ratusan kereta simulasi secara mulus langsung di GPU, ringan untuk ponsel kelas menengah hingga bawah.
- **Mode Zoom Mendalam (*Deep Zoom*) & Visual Kereta Khusus** — Jalur ganda A/B, terowongan bawah tanah MRT (Senayan–Bundaran HI), papan jalur skematik stasiun transit utama (Manggarai, Tanah Abang, Duri, Jakarta Kota, Kampung Bandan, Jatinegara), rangkaian KRL per gerbong, serta visual khusus MRT Ratangga 6 kereta hitam-perak metalik.
- **Putar Balik Terminus Berkelanjutan** — Kereta yang tiba di stasiun akhir tetap tampil berhenti di peron hingga jadwal keberangkatan berikutnya dan otomatis memperbarui rute/tujuan tanpa menghilang.
- **Detail Stasiun, Jalur, Rute Vertikal & Info Gangguan/Kepadatan** — Papan jalur skematik dengan ilustrasi kereta mendekat, estimasi waktu tiba (jadwal referensi), notifikasi gangguan layanan, laporan kepadatan komunitas anonim, dan fakta singkat tiap stasiun.
- **Kontrol Simulasi Waktu** — Berjalan mengikuti waktu WIB saat ini secara default, dengan opsi jeda, percepat (hingga 20×), dan geser jam simulasi.
- **Bilingual (ID & EN) & Tanpa Login** — Gratis, bebas iklan, mendukung akses publik tanpa akun, dan tanpa meminta izin lokasi GPS.

---

## Jaringan Rel Jabodetabek

| Moda & Lintas | Kode | Warna Identitas |
| --- | :---: | --- |
| **KRL Commuter Line Bogor** (termasuk cabang Nambo) | `BGR` | `#D7263D` Merah |
| **KRL Commuter Line Cikarang** (Full & Half Racket) | `CKR` | `#1C6FD4` Biru |
| **KRL Commuter Line Rangkasbitung** | `RKB` | `#178A4B` Hijau |
| **KRL Commuter Line Tangerang** | `TNG` | `#A85A00` Cokelat / Oranye |
| **KRL Commuter Line Tanjung Priok** | `TJP` | `#B02E86` Magenta |
| **MRT Jakarta** (Lin Utara–Selatan: Lebak Bulus ↔ Bundaran HI · Layang & Bawah Tanah) | `MRT` | `#18181B` Hitam / Perak Metalik |
| **LRT Jabodebek & LRT Jakarta** *(Cibubur, Bekasi, Lin Selatan)* | `CB` / `BK` / `LRTJ` | `#0284C7` / `#0D9488` / `#EA580C` |

---

## Sumber Data & Transparansi

| Komponen | Sumber | Status |
| --- | --- | --- |
| **Jadwal KRL** | [DJKA Kemenhub — GAPEKA Jawa 2026 (KP-DJKA 116/2026, Lampiran II)](https://djka.kemenhub.go.id/uploads/202611/KP%20DJKA%20116%20TAHUN%202026%20GAPEKA%20JAWA.pdf) — berlaku 1 Des 2026 (1.159 perjalanan KRL Jabodetabek) | `SIMULASI JADWAL` · Bukan GPS live |
| **Jadwal MRT & LRT** | [PT MRT Jakarta](https://jakartamrt.co.id/id/peta-jalur-dan-jadwal) & referensi headway publik operator LRT | `ESTIMASI HEADWAY` · Bukan GPS live |
| **Geometri Rel & Stasiun** | [OpenStreetMap](https://www.openstreetmap.org/) | `KANDIDAT / SKEMATIK` · Bukan geometri resmi |
| **Papan Jalur Stasiun** | Tata letak skematik internal Trakarta | `SKEMATIK` · Referensi visual saja |
| **Peta Dasar (*Basemap*)** | [OpenFreeMap](https://openfreemap.org/) (*Positron*) | Peta vektor terbuka |

Untuk jadwal resmi dan posisi kereta real-time, silakan merujuk langsung ke [KAI Commuter (`commuterline.id`)](https://commuterline.id/), [PT MRT Jakarta (`jakartamrt.co.id`)](https://jakartamrt.co.id/), atau aplikasi resmi **C-Access** / **Access by KAI** / **MyMRTJ**.

---

## Arsitektur & Teknologi

- **Frontend:** TypeScript 5 + Vite 5 + Vanilla DOM (ringan, tanpa overhead framework berat)
- **Peta & Rendering:** MapLibre GL JS + Custom WebGL1-safe Layer (Mercator GPU buffers, shader chevrons/stripes/trails)
- **Mesin Simulasi:** Web Worker (`src/worker/simulation.worker.ts`) untuk interpolasi jadwal di luar *main thread*
- **PWA & Hosting:** Service Worker offline-ready, di-deploy statis di Cloudflare Pages

---

## Menjalankan Secara Lokal

Prasyarat: **Node.js 18+**

```bash
# 1. Clone repositori
git clone https://github.com/kabouls/trakarta.git
cd trakarta

# 2. Pasang dependensi
npm install

# 3. Jalankan server pengembangan
npm run dev

# 4. Jalankan pengujian & build produksi
npm test
npm run build
```

---

## Prinsip Proyek

- Selalu membedakan label **`RESMI` / `JADWAL` / `SIMULASI` / `LIVE` / `KOMUNITAS` / `USANG`**.
- Tidak pernah melabeli interpolasi jadwal sebagai pelacakan GPS atau data live.
- Tidak mengarang nomor jalur, peron, atau ETA resmi.
- Privasi utama: penelusuran publik tanpa login dan tanpa permintaan GPS.

---

<div align="center">
  Dibuat untuk para pengguna transportasi rel Jabodetabek (KRL, MRT & LRT) · <a href="https://trakarta.pages.dev">trakarta.pages.dev</a>
</div>
