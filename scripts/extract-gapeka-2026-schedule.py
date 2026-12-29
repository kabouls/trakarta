#!/usr/bin/env python3
"""
Extract official GAPEKA 2026 KRL Commuter Line Jabodetabek station-by-station schedules
from DJKA KP-DJKA 116 Tahun 2026 (Lampiran II: Buku Perjalanan Kereta Api)
into public/data/schedule.json.
"""
import json
import math
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
PDF_PATH = ROOT / "data" / "raw" / "KP_DJKA_116_TAHUN_2026_GAPEKA_JAWA.pdf"
STATIONS_PATH = ROOT / "public" / "data" / "stations.json"
OUT_PATH = ROOT / "public" / "data" / "schedule.json"

ROUTE_MAP = {
    "COMMUTER LINE BOGOR": "BOGOR",
    "COMMUTER LINE CIKARANG": "CIKARANG",
    "COMMUTER LINE RANGKASBITUNG": "RANGKASBITUNG",
    "COMMUTER LINE TANGERANG": "TANGERANG",
    "COMMUTER LINE TANJUNGPRIUK": "TANJUNGPRIUK",
    "COMMUTER LINE TANJUNG PRIOK": "TANJUNGPRIUK",
}

KA_HEADER_RE = re.compile(
    r"KA\s+([0-9A-Z\-]+)\s*\((Commuter Line[^)]+)\)",
    re.IGNORECASE,
)
ANY_KA_HEADER_RE = re.compile(r"\bKA\s+[0-9A-Z\-]+\s*\(", re.IGNORECASE)
STATION_CODE_RE = re.compile(r"\(([A-Z]{2,5})\)")
TIME_RE = re.compile(r"\b(\d{2}):(\d{2}):(\d{2})\b")

# Map any GAPEKA PDF station code aliases to canonical stations.json IDs
CODE_ALIASES = {
    "JAK": "JAKK",
    "JKT": "JAKK",
    "TP": "TPK",
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def parse_hms(h: str, m: str, s: str) -> int:
    return int(h) * 3600 + int(m) * 60 + int(s)


def normalize_headsign(station_name: str, station_id: str) -> str:
    special = {
        "JAKK": "JAKARTAKOTA",
        "KPB": "KAMPUNGBANDAN",
        "THB": "TANAHABANG",
        "TPK": "TANJUNGPRIUK",
        "PRP": "PARUNGPANJANG",
        "BJD": "BOJONGGEDE",
        "DPB": "DEPOKBARU",
        "BKST": "BEKASITIMUR",
    }
    if station_id in special:
        return special[station_id]
    return re.sub(r"\s+", "", station_name).upper()


def direction_from_num(train_num: str) -> int:
    digits = re.findall(r"\d+", train_num)
    if not digits:
        return 0
    return int(digits[-1]) % 2


def finalize_trip(raw_trip: dict, station_by_id: dict, station_idx: dict, unknown_codes: Counter):
    raw_stops = raw_trip["stops"]
    if len(raw_stops) < 2:
        return None

    # Filter to valid stops (skip pass-through Ls and unknown non-KRL codes)
    stops = []
    for st in raw_stops:
        if st["is_pass"]:
            continue
        code = CODE_ALIASES.get(st["code"], st["code"])
        if code not in station_idx:
            unknown_codes[code] += 1
            continue
        stops.append({
            "code": code,
            "idx": station_idx[code],
            "arr": st["arr"],
            "dep": st["dep"],
        })

    if len(stops) < 2:
        return None

    # Unwrap midnight rollover across timed stops (e.g. 23:55 -> 00:05 becomes 86700)
    prev_t = None
    for st in stops:
        for field in ("arr", "dep"):
            val = st[field]
            if val is None:
                continue
            if prev_t is not None and val < prev_t - 6 * 3600:
                val += 86400
            st[field] = val
            if prev_t is None or val > prev_t:
                prev_t = val
        # Ensure arr <= dep after unwrapping
        if st["arr"] is not None and st["dep"] is not None and st["dep"] < st["arr"]:
            if st["arr"] - st["dep"] > 12 * 3600:
                st["dep"] += 86400
            else:
                st["arr"], st["dep"] = st["dep"], st["arr"]

    # Must have timed first and last stops (trim untimed leading/trailing if any)
    while stops and stops[0]["dep"] is None and stops[0]["arr"] is None:
        stops.pop(0)
    while stops and stops[-1]["arr"] is None and stops[-1]["dep"] is None:
        stops.pop()
    if len(stops) < 2:
        return None

    # Distance-weighted interpolation for intermediate Sb/Berh halts
    i = 0
    while i < len(stops):
        if stops[i]["arr"] is not None:
            i += 1
            continue
        # Find previous timed stop (i - 1) and next timed stop (j)
        prev_i = i - 1
        j = i + 1
        while j < len(stops) and stops[j]["arr"] is None:
            j += 1
        if prev_i < 0 or j >= len(stops):
            break

        t_start = stops[prev_i]["dep"] if stops[prev_i]["dep"] is not None else stops[prev_i]["arr"]
        t_end = stops[j]["arr"] if stops[j]["arr"] is not None else stops[j]["dep"]
        dt = max(60, t_end - t_start)

        # Cumulative geographic distance from prev_i to j
        cum = [0.0]
        for k in range(prev_i + 1, j + 1):
            a = station_by_id[stops[k - 1]["code"]]
            b = station_by_id[stops[k]["code"]]
            d_km = max(0.3, haversine_km(a["lat"], a["lon"], b["lat"], b["lon"]))
            cum.append(cum[-1] + d_km)
        total_km = cum[-1] or 1.0

        for k in range(prev_i + 1, j):
            frac = cum[k - prev_i] / total_km
            t_mid = int(round(t_start + frac * dt))
            # 30s dwell at intermediate halt
            arr_t = max(t_start + 30, min(t_end - 30, t_mid - 15))
            dep_t = min(t_end - 20, arr_t + 30)
            stops[k]["arr"] = arr_t
            stops[k]["dep"] = dep_t

        i = j

    # Final monotonicity enforcement & compact [stationIdx, arrSec, depSec] tuple
    compact_stops = []
    last_t = -1
    for st in stops:
        arr = st["arr"] if st["arr"] is not None else st["dep"]
        dep = st["dep"] if st["dep"] is not None else st["arr"]
        if arr is None or dep is None:
            continue
        if arr < last_t:
            arr = last_t
        if dep < arr:
            dep = arr
        compact_stops.append([st["idx"], int(arr), int(dep)])
        last_t = int(dep)

    if len(compact_stops) < 2:
        return None

    last_code = stops[-1]["code"]
    last_st = station_by_id[last_code]
    headsign = normalize_headsign(last_st["name"], last_code)
    num = raw_trip["num"]

    return {
        "id": num,
        "num": num,
        "r": raw_trip["route"],
        "d": direction_from_num(num),
        "h": headsign,
        "s": compact_stops,
    }


def main():
    stations_data = json.loads(STATIONS_PATH.read_text(encoding="utf-8"))
    stations_list = stations_data["stations"]
    station_ids = sorted(st["id"] for st in stations_list)
    station_idx = {sid: idx for idx, sid in enumerate(station_ids)}
    station_by_id = {st["id"]: st for st in stations_list}

    doc = pymupdf.open(str(PDF_PATH))
    raw_trips = []
    current_trip = None

    # Lampiran II Commuter Line Jabodetabek section is inside pages 830..1530
    for pno in range(830, 1530):
        page = doc[pno]
        blocks = sorted(page.get_text("blocks"), key=lambda b: (round(b[1], 1), round(b[0], 1)))

        for b in blocks:
            txt = b[4].strip()
            if not txt:
                continue

            # Check for a new KA train header
            m_ka = KA_HEADER_RE.search(txt)
            if m_ka:
                # Ignore TOC / list-of-trains pages where multiple KA headers appear on one page without a table
                if "Lintas Pelayanan" in txt and txt.count("KA ") > 2:
                    continue
                route_key = " ".join(m_ka.group(2).split()).upper()
                route_id = ROUTE_MAP.get(route_key)
                if current_trip is not None:
                    raw_trips.append(current_trip)
                    current_trip = None
                if route_id is not None:
                    current_trip = {
                        "num": m_ka.group(1).strip(),
                        "route": route_id,
                        "stops": [],
                    }
                continue

            # If any non-Commuter-Line KA header appears, close the previous KRL trip immediately
            if current_trip is not None and ANY_KA_HEADER_RE.search(txt):
                raw_trips.append(current_trip)
                current_trip = None
                continue

            if current_trip is None:
                continue

            # Parse a station stop row block (must contain "(CODE)")
            m_code = STATION_CODE_RE.search(txt)
            if not m_code:
                continue
            code = m_code.group(1).strip().upper()
            lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]

            # Skip pass-through stations ("Ls")
            is_pass = any(ln == "Ls" or ln.startswith("Ls ") for ln in lines)
            times = [parse_hms(*t) for t in TIME_RE.findall(txt)]

            if is_pass:
                arr, dep = None, None
            elif len(times) >= 2:
                t1, t2 = times[0], times[1]
                # Handle midnight crossing between arrival & departure (e.g. 23:59:30 & 00:00:30)
                if abs(t1 - t2) > 12 * 3600:
                    arr, dep = max(t1, t2), min(t1, t2) + 86400
                else:
                    arr, dep = min(t1, t2), max(t1, t2)
            elif len(times) == 1:
                arr = dep = times[0]
            else:
                # Intermediate halt ("Sb" / "Berh") without printed clock time
                arr, dep = None, None

            # Avoid duplicate consecutive identical station codes
            if current_trip["stops"] and current_trip["stops"][-1]["code"] == code:
                continue

            current_trip["stops"].append({
                "code": code,
                "is_pass": is_pass,
                "arr": arr,
                "dep": dep,
            })

    if current_trip is not None:
        raw_trips.append(current_trip)

    unknown_codes = Counter()
    final_trips = []
    seen_ids = set()
    route_counts = Counter()

    for rt in raw_trips:
        trip = finalize_trip(rt, station_by_id, station_idx, unknown_codes)
        if not trip:
            continue
        # Ensure unique trip ID
        base_id = trip["id"]
        tid = base_id
        suffix = 2
        while tid in seen_ids:
            tid = f"{base_id}_{suffix}"
            suffix += 1
        trip["id"] = tid
        seen_ids.add(tid)
        final_trips.append(trip)
        route_counts[trip["r"]] += 1

    # Sort deterministically by route then first departure time
    final_trips.sort(key=lambda t: (t["r"], t["s"][0][1], t["num"]))

    payload = {
        "meta": {
            "source": "DJKA GAPEKA 2026 Official Decree (KP-DJKA 116 Tahun 2026, Lampiran II — effective 1 Dec 2026; intermediate Sb/Berh halts distance-interpolated)",
            "status": "SCHEDULE_SIMULATION",
            "geometryStatus": "CANDIDATE_SCHEMATIC_NOT_OFFICIAL",
            "effectiveDate": "2026-12-01",
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        },
        "stationIds": station_ids,
        "trips": final_trips,
    }

    OUT_PATH.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")

    print(f"Extracted {len(final_trips)} GAPEKA 2026 KRL Jabodetabek trips -> {OUT_PATH.name} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")
    for r, c in sorted(route_counts.items()):
        print(f"  {r}: {c}")
    if unknown_codes:
        print("Unknown/skipped station codes:", dict(unknown_codes))


if __name__ == "__main__":
    main()
