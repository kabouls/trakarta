<div align="center">

# Trakarta

**Interactive Map & Schedule Simulation for Jabodetabek KRL Commuter Line**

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
> **Not Live / GPS Tracking — Not an Official KAI Commuter App**
>
> Trakarta is an independent transit project. Train positions shown on the map are **schedule-based simulations estimated from a public weekday GTFS reference snapshot**, **not** live GPS tracking. Deep-zoom tracks and station boards are **schematic / candidate geometry**, not official KAI Commuter or DJKA operational CAD.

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

- **Vector Basemap + Custom WebGL Layer (30–60 FPS)** — Renders all 5 Jabodetabek KRL lines and hundreds of simulated trains smoothly on the GPU, tuned for low-end and mid-range mobile devices.
- **Deep-Zoom Schematic View** — Directional A/B track pairs, junctions, schematic station track boards for major interchanges (Manggarai, Tanah Abang, Duri, Jakarta Kota, Kampung Bandan, Jatinegara), and multi-car train visuals.
- **Station, Lane & Vertical Route Details** — Schematic track boards with approaching-train illustrations, reference-schedule ETAs, motion state indicators, and curated station fun facts.
- **Time Simulation Controls** — Follows current WIB time by default, with play/pause, speed controls (up to 20×), and time scrubbing.
- **Bilingual (ID & EN) & No Login Required** — Free, ad-free, public browsing without an account, and no GPS permission required.

---

## 5 Jabodetabek KRL Lines

| Line | Code | Identity Color |
| --- | :---: | --- |
| **Commuter Line Bogor** (incl. Nambo branch) | `BGR` | `#D7263D` Red |
| **Commuter Line Cikarang** (Full & Half Racket) | `CKR` | `#1C6FD4` Blue |
| **Commuter Line Rangkasbitung** | `RKB` | `#178A4B` Green |
| **Commuter Line Tangerang** | `TNG` | `#A85A00` Brown / Amber |
| **Commuter Line Tanjung Priok** | `TJP` | `#B02E86` Magenta |

---

## Data Sources & Provenance

| Layer | Source | Status |
| --- | --- | --- |
| **Train Schedules** | [DJKA Kemenhub — Official GAPEKA 2026 Decree (KP-DJKA 116/2026, Annex II)](https://djka.kemenhub.go.id/uploads/202611/KP%20DJKA%20116%20TAHUN%202026%20GAPEKA%20JAWA.pdf) — effective 1 Dec 2026 (1,159 Jabodetabek KRL trips) | `SCHEDULE SIMULATION` · Not live GPS |
| **Track & Station Geometry** | [OpenStreetMap](https://www.openstreetmap.org/) | `CANDIDATE / SCHEMATIC` · Not official geometry |
| **Station Track Boards** | Trakarta internal schematic layouts | `SCHEMATIC` · Visual reference only |
| **Vector Basemap** | [OpenFreeMap](https://openfreemap.org/) (*Positron*) | Open vector map tiles |

For official timetables and live train positions, please refer to [KAI Commuter (`commuterline.id`)](https://commuterline.id/) or the official **C-Access** / **Access by KAI** apps.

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
  Built for Jabodetabek KRL commuters · <a href="https://trakarta.pages.dev">trakarta.pages.dev</a>
</div>
