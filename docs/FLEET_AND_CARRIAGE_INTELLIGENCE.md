# Fleet & Carriage Intelligence

## Goal
Show verified physical rolling-stock information separately from a scheduled trip, and show time-bounded community observations at train and individual-carriage level. Never imply that a scheduled trip ID identifies the physical trainset unless a trusted source explicitly links them.

## 1. Train / trainset detail

Show fields only when supported by a source:
- Operator and fleet family / series (e.g. CLI-125, CLI-225, JR/E-series family where verified).
- Trainset identifier (TS / trainset number), if published by the operator or another approved source.
- Individual car numbers / serials, in physical formation order, only when verified.
- Formation length / stamformasi (SF8, SF10, SF12), with the effective date and source.
- Manufacturer, build year, technical family, and known accessibility/facility attributes where sourced.
- Current operational assignment or route only when an official operational feed or a clearly labelled, fresh observation supports it.

Do not expose internal maintenance, security-sensitive operational details, or personal data. Do not scrape private systems or infer car identities from photographs. Publicly documented car serials may be shown with provenance.

### Identity resolution rules
- `trip_id` = scheduled service, not physical trainset.
- `train_instance` = one scheduled trip on a service date.
- `trainset` = physical consist / formation.
- `car_unit` = an individual physical car in a trainset.
- A mapping from train instance to trainset must have its own source, valid time window, and confidence/evidence label.
- If trainset mapping is unknown, show “Identitas rangkaian belum terverifikasi”. Never fill it from a guessed loop, route, or crowd report.
- If formation is known but car serials are not, show carriage positions (1..N) and say that serial numbers are unavailable.
- Carriage numbering convention must be explicit (e.g. direction/leading-end convention); do not assume “front” is stable across reversals.

## 2. Per-carriage community intelligence

For a selected train, show a carriage strip in physical order. Each carriage can show:
- Crowd level: very low / low / moderate / high / very high.
- Seat availability: many / some / none observed / unknown. This is a qualitative observation, not a promise.
- Optional accessibility/facility observations only where the product has a clear taxonomy and moderation.
- Number of recent reports, distinct contributors, latest report time, and whether reports agree or conflict.
- Freshness state: current / aging / expired.

Do not infer a carriage's condition from whole-train crowd level. Do not show “empty” or exact passenger counts from sparse reports. When no report exists, show “Belum ada laporan terbaru”, not “sepi”. When reports conflict, show the conflict rather than averaging it away.

### Initial freshness policy
- Carriage/train crowd report: current for 10 minutes; aging from 10–20 minutes; expired after 20 minutes.
- Seat observation follows the same short-lived policy.
- These are initial product defaults and must be validated with real usage; expired observations remain historical but are excluded from current summaries.

### Aggregation
- Count distinct contributors, not just submissions.
- Show sample size and timestamp beside every aggregate.
- Keep crowd and seat availability as separate dimensions.
- A confirmation is not an independent report.
- Avoid percentages and numeric confidence until calibrated against observed accuracy.
- If fewer than two independent reports exist, explicitly say the sample is very limited.
- Do not produce a whole-train estimate by averaging carriage reports unless every carriage is represented and the aggregation method is validated. Prefer per-carriage display.

## 3. Provenance and disclosure — mandatory

Every displayed operational or community data point must expose:
- **Source type:** OFFICIAL, AUTHORIZED_PARTNER, COMMUNITY, DERIVED, SIMULATED, or UNKNOWN.
- **Source name:** e.g. KAI Commuter, DJKA, a named public dataset, or “Pengguna KRL”.
- **Source reference:** URL / feed identifier / report IDs where appropriate.
- **Retrieved / submitted time** and **effective / observed time** where different.
- **Coverage / limitation:** which line, train, carriage, date range, or population the source actually covers.
- **Verification state:** VERIFIED, PARTIALLY_VERIFIED, UNVERIFIED, CONFLICTING, STALE, or SIMULATED.

UI copy examples:
- “Formasi SF12 · Sumber: KAI Commuter · diperbarui 17 Des 2026.”
- “Kereta 4: ramai · 3 laporan independen · laporan terbaru 2 menit lalu · Sumber: komunitas · bukan data resmi.”
- “Nomor seri tiap kereta belum tersedia dari sumber yang dapat diverifikasi.”
- “Tidak ada laporan terbaru. Kondisi gerbong belum diketahui.”
- “Data simulasi untuk demonstrasi — bukan posisi atau kondisi operasional aktual.”

Do not use one global disclaimer as a substitute for field-level provenance. Each card, chart, and carriage segment must retain its own source/freshness label. If a field has mixed sources, show them separately rather than collapsing into a single source.

## 4. Source hierarchy

1. Official operator / government publication or authenticated official API/feed.
2. Authorized partner feed with documented permission and terms.
3. Publicly accessible structured datasets with documented license and freshness.
4. Community submissions, confirmations, and observations.
5. Derived values (e.g. calculated formation display) with formula and parent sources.
6. Simulation/demo values, clearly marked and never blended into live data.

A source registry must record owner, URL, license/terms, retrieval method, update cadence, coverage, last successful retrieval, and validation status. Public accessibility is not equivalent to permission to republish or an API license.

## 5. Initial source findings (not a complete fleet database)

- KAI Commuter has publicly described multiple formations, including SF8, SF10, and SF12, and published fleet-series information for CLI-125 and CLI-225.
- KAI Commuter's 2025 publication identifies CLI-125 as 12 cars per trainset (SF12).
- KAI Commuter's 2025 publication describes CLI-225 and identifies early service assignments; this is historical assignment information, not proof of today's assignment.
- KAI's 17 December 2026 publication says the eighth CLI-225 / iE305 trainset entered service in SF12 on Bogor Line. This is a time-stamped official fleet update, not a complete per-trip trainset tracker.
- Public sources found so far do not provide a complete, current, machine-readable mapping of every scheduled trip to physical trainset and every car serial. Therefore those fields must remain unknown unless another verified source is found.

Source references:
- KAI Commuter, CLI-125 / three new trainsets: https://www.kci.id/informasi-publik/berita/tingkatkan-layanan-commuter-line-kai-commuter-operasikan-tiga-rangkaian-krl-baru-fasilitas-dan-teknologi-di-cli-125-yang-terbaru-untuk-memudahkan-para-pengguna
- KAI Commuter, CLI-225 service introduction: https://www.kci.id/id/informasi-publik/berita/kai-commuter-bersama-inka-operasikan-dua-rangkaian-krl-baru-pada-lintas-bogor
- KAI, 17 December 2026 CLI-225 eighth trainset update: https://www.kai.id/publikasi/artikel-berita/kapasitas-commuter-line-bogor-bertambah-krl-inka-rangkaian-kedelapan-resmi-beroperasi

## 6. Acceptance criteria
- Train detail distinguishes scheduled trip, train instance, physical trainset, and individual cars.
- Formation and serial numbers are independently source-attributed.
- Unknown trainset/car serials remain unknown; no inferred identity is shown as fact.
- Every carriage crowd/seat tile shows source type, report count, latest observation time, and freshness.
- Community information is explicitly labelled non-official and potentially inaccurate.
- No report is not interpreted as low crowding.
- Conflicting reports remain visible as conflicting.
- Simulated data is visually and semantically separated from operational and community data.
