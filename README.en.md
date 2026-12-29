<div align="center">

# Trakarta

**Interactive Rail Transit Map & Schedule Simulation for Jabodetabek (KRL Commuter Line, MRT Jakarta & LRT)**

[![Live Demo](https://img.shields.io/badge/Open_App-trakarta.pages.dev-1C6FD4?style=for-the-badge)](https://trakarta.pages.dev)
[![Android APK](https://img.shields.io/badge/Download_APK-Android_8%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/kabouls/trakarta/releases/latest/download/Trakarta-v1.0.0-android.apk)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![MapLibre GL](https://img.shields.io/badge/MapLibre_GL-WebGL-396CB2?style=for-the-badge)](https://maplibre.org/)
[![PWA Ready](https://img.shields.io/badge/PWA-Offline_Ready-178A4B?style=for-the-badge)](https://trakarta.pages.dev)

[🇮🇩 Bahasa Indonesia](./README.md) · **🇬🇧 English**

<br />

<a href="https://trakarta.pages.dev">
  <img src="./public/og-preview.png" alt="Trakarta Jabodetabek KRL Map Preview" width="840" />
</a>

</div>

---

> [!IMPORTANT]
> **Not Live / GPS Tracking — Not an Official Operator App**
>
> Trakarta is an independent transit project for Greater Jakarta's rail network (KRL Commuter Line, MRT Jakarta, and LRT expansion). Train positions shown on the map are **schedule & headway-based simulations estimated from public reference data** (DJKA GAPEKA 2026 & operator headways), **not** live GPS tracking. Deep-zoom tracks and station boards are **schematic / candidate geometry**, not official KAI Commuter, MRT Jakarta, KAI, or DJKA operational CAD.

---

## Download Android App (APK Sideload)

> [!NOTE]
> **Android 8.0+ Only (Sideload APK)** — Not on Google Play Store yet, and no native iOS app. **iPhone / iOS** users can open [trakarta.pages.dev](https://trakarta.pages.dev) in Safari and tap **Share → Add to Home Screen** (PWA).

- **Direct APK Download (`1.97 MB`):** [Trakarta-v1.0.0-android.apk](https://github.com/kabouls/trakarta/releases/latest/download/Trakarta-v1.0.0-android.apk) *(see all builds on [GitHub Releases](https://github.com/kabouls/trakarta/releases))*
- **Automatic live updates:** Once installed, UI, map, and schedule updates arrive automatically when online, while staying offline-capable via the Service Worker cache.
- **Sideload & Trust Notice:**
  - Because this is an independent open-source sideload APK outside Google Play, Android will prompt **"Install unknown apps"** and Google Play Protect may display an *"unrecognized developer"* warning. This is standard for all sideloaded APKs.
  - The app requests **only `INTERNET` permission** (zero GPS/location, contacts, camera, or storage permissions).
  - The entire source code is public in this repository so anyone can audit or compile it from scratch.
- **Checksum & VirusTotal Verification:**
  - **SHA-256:** `9303ab89d575deecd152f5f059f837c4d3b53501acb734ed37cfb547cf71d1fe`
  - **VirusTotal Report:** [View VirusTotal scan report ↗](https://www.virustotal.com/gui/file/9303ab89d575deecd152f5f059f837c4d3b53501acb734ed37cfb547cf71d1fe)

---

## Key Features

- **Vector Basemap + Custom WebGL Layer (30–60 FPS)** — Renders Jabodetabek's rail network (5 KRL Commuter Line corridors, MRT Jakarta North–South Line elevated & underground, plus LRT expansion) and hundreds of simulated trains smoothly on the GPU, tuned for low-end and mid-range mobile devices.
- **Deep-Zoom Schematic View & Distinct Rolling Stock** — Directional A/B track pairs, MRT underground tunnel styling (Senayan–Bundaran HI), schematic station track boards for major interchanges (Manggarai, Tanah Abang, Duri, Jakarta Kota, Kampung Bandan, Jatinegara), multi-car KRL trains, and aerodynamic black/metallic-silver 6-car MRT Ratangga visuals.
- **Continuous Terminus Turnarounds** — Trains arriving at terminal stations stay visibly parked at the platform until their next scheduled departure and seamlessly transition to their outbound route/destination without vanishing.
- **Station, Lane, Vertical Route & Live Status/Crowd Details** — Schematic track boards with approaching-train illustrations, reference-schedule ETAs, service disruption notifications, anonymous community crowd reports, and curated station fun facts.
- **Time Simulation Controls** — Follows current WIB time by default, with play/pause, speed controls (up to 20×), and time scrubbing.
- **Bilingual (ID & EN) & No Login Required** — Free, ad-free, public browsing without an account, and no GPS permission required.

---

## Jabodetabek Rail Network

| Mode & Line | Code | Identity Color |
| --- | :---: | --- |
| **KRL Commuter Line Bogor** (incl. Nambo branch) | `BGR` | `#D7263D` Red |
| **KRL Commuter Line Cikarang** (Full & Half Racket) | `CKR` | `#1C6FD4` Blue |
| **KRL Commuter Line Rangkasbitung** | `RKB` | `#178A4B` Green |
| **KRL Commuter Line Tangerang** | `TNG` | `#A85A00` Brown / Amber |
| **KRL Commuter Line Tanjung Priok** | `TJP` | `#B02E86` Magenta |
| **MRT Jakarta** (North–South Line: Lebak Bulus ↔ Bundaran HI · Elevated & Underground) | `MRT` | `#18181B` Obsidian / Metallic Silver |
| **LRT Jabodebek & LRT Jakarta** *(Cibubur, Bekasi, South Line)* | `CB` / `BK` / `LRTJ` | `#0284C7` / `#0D9488` / `#EA580C` |

---

## Data Sources & Provenance

| Layer | Source | Status |
| --- | --- | --- |
| **KRL Schedules** | [DJKA Kemenhub — Official GAPEKA 2026 Decree (KP-DJKA 116/2026, Annex II)](https://djka.kemenhub.go.id/uploads/202611/KP%20DJKA%20116%20TAHUN%202026%20GAPEKA%20JAWA.pdf) — effective 1 Dec 2026 (1,159 Jabodetabek KRL trips) | `SCHEDULE SIMULATION` · Not live GPS |
| **MRT & LRT Schedules** | [PT MRT Jakarta](https://jakartamrt.co.id/id/peta-jalur-dan-jadwal) & public operator headway references | `HEADWAY ESTIMATE` · Not live GPS |
| **Track & Station Geometry** | [OpenStreetMap](https://www.openstreetmap.org/) | `CANDIDATE / SCHEMATIC` · Not official geometry |
| **Station Track Boards** | Trakarta internal schematic layouts | `SCHEMATIC` · Visual reference only |
| **Vector Basemap** | [OpenFreeMap](https://openfreemap.org/) (*Positron*) | Open vector map tiles |

For official timetables and live train positions, please refer to [KAI Commuter (`commuterline.id`)](https://commuterline.id/), [PT MRT Jakarta (`jakartamrt.co.id`)](https://jakartamrt.co.id/), or the official **C-Access** / **Access by KAI** / **MyMRTJ** apps.

---

## Tech Stack & Architecture

- **Frontend:** TypeScript 5 + Vite 5 + lightweight Vanilla DOM UI
- **Mapping & Rendering:** MapLibre GL JS + Custom WebGL1-safe Layer (Mercator GPU buffers, shader chevrons/stripes/trails)
- **Simulation Engine:** Web Worker (`src/worker/simulation.worker.ts`) for off-main-thread timetable interpolation
- **PWA & Hosting:** Offline-ready Service Worker, static deployment on Cloudflare Pages

---

## Running Locally

Prerequisite: **Node.js 18+**

```bash
# 1. Clone the repository
git clone https://github.com/kabouls/trakarta.git
cd trakarta

# 2. Install dependencies
npm install

# 3. Start the development server
npm run dev

# 4. Run unit tests & production build
npm test
npm run build
```

---

## Product Principles

- Always keep **`OFFICIAL` / `SCHEDULED` / `SIMULATED` / `LIVE` / `COMMUNITY` / `STALE`** labels distinct.
- Never label schedule interpolation as live GPS tracking.
- Never invent official track numbers, platforms, or real-time ETAs.
- Privacy-first: public browsing requires no login and manual mode never requests location.

---

<div align="center">
  Built for Greater Jakarta rail commuters (KRL, MRT & LRT) · <a href="https://trakarta.pages.dev">trakarta.pages.dev</a>
</div>
