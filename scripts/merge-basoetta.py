"""
Extract official DJKA GAPEKA 2026 Commuter Line Basoetta (KA Bandara Soekarno-Hatta)
from KP_DJKA_116_TAHUN_2026_GAPEKA_JAWA.pdf + OSM relation 17675694,
and merge into Trakarta v2 public/data/{corridors,stations,schedule}.json.

Idempotent: strips any previous BASOETTA entries before re-inserting.
"""

import json
import math
import re
from pathlib import Path
import pymupdf

ROOT = Path(r"d:\BUL\trakarta\trakarta-experimental")
DATA_DIR = ROOT / "public" / "data"
PDF_PATH = ROOT / "data" / "raw" / "KP_DJKA_116_TAHUN_2026_GAPEKA_JAWA.pdf"
OSM_PATH = Path(r"C:\Users\iputr\.gemini\antigravity\brain\c8dfec21-80a8-4e29-ae90-5b8935537422\scratch\osm_basoetta.json")

WORLD_PX_AT_Z1735 = 512.0 * (2.0 ** 17.35)
DEEP_TRACK_HALF_GAP_MERC = 7.2 / WORLD_PX_AT_Z1735

BST_LAT = -6.127128
BST_LON = 106.652947
DU_LAT = -6.155389
DU_LON = 106.801283

TIME_RE = re.compile(r"^(\d{2}):(\d{2}):(\d{2})$")
STATION_CODE_RE = re.compile(r"\(([A-Z]{2,5})\)\s*$")
BST_HEADER_RE = re.compile(r"KA\s+(\d+[A-Z]?)\s*\(Commuter\s+Line\s+BST\)\s*Lintas\s+Pelayanan\s+([A-Z]+)\s*-\s*([A-Z]+)", re.I)
ANY_KA_HEADER_RE = re.compile(r"KA\s+\d+[A-Z]?\s*\(", re.I)


def to_merc(lon: float, lat: float) -> tuple[float, float]:
    mx = (lon + 180.0) / 360.0
    rad = math.radians(lat)
    my = (1.0 - math.log(math.tan(rad) + 1.0 / math.cos(rad)) / math.pi) / 2.0
    return mx, my


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def parse_hms(s: str) -> int:
    m = TIME_RE.match(s.strip())
    if not m:
        return -1
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + int(m.group(3))


def offset_merc_polyline(merc: list[float], offset_merc: float) -> list[float]:
    n = len(merc) // 2
    if n < 2:
        return list(merc)
    seg_nx, seg_ny = [], []
    for i in range(n - 1):
        dx = merc[(i + 1) * 2] - merc[i * 2]
        dy = merc[(i + 1) * 2 + 1] - merc[i * 2 + 1]
        l = math.hypot(dx, dy)
        if l > 1e-11:
            seg_nx.append(-dy / l)
            seg_ny.append(dx / l)
        else:
            seg_nx.append(seg_nx[-1] if seg_nx else 0.0)
            seg_ny.append(seg_ny[-1] if seg_ny else 1.0)
    out = []
    for i in range(n):
        if i == 0:
            nx, ny = seg_nx[0], seg_ny[0]
        elif i == n - 1:
            nx, ny = seg_nx[-1], seg_ny[-1]
        else:
            mx, my = seg_nx[i - 1] + seg_nx[i], seg_ny[i - 1] + seg_ny[i]
            ml = math.hypot(mx, my)
            if ml > 1e-9:
                ux, uy = mx / ml, my / ml
                dot = max(0.6, ux * seg_nx[i] + uy * seg_ny[i])
                sc = min(1.5, 1.0 / dot)
                nx, ny = ux * sc, uy * sc
            else:
                nx, ny = seg_nx[i], seg_ny[i]
        out.append(round(merc[i * 2] + nx * offset_merc, 9))
        out.append(round(merc[i * 2 + 1] + ny * offset_merc, 9))
    return out


def build_corridor(cid: str, name: str, coords: list[tuple[float, float]]) -> dict:
    merc = []
    cum_m = [0.0]
    total_m = 0.0
    for i, (lon, lat) in enumerate(coords):
        mx, my = to_merc(lon, lat)
        merc.extend([round(mx, 9), round(my, 9)])
        if i > 0:
            total_m += haversine_m(coords[i - 1][1], coords[i - 1][0], lat, lon)
            cum_m.append(round(total_m, 2))
    lane_neg = offset_merc_polyline(merc, -DEEP_TRACK_HALF_GAP_MERC)
    lane_pos = offset_merc_polyline(merc, DEEP_TRACK_HALF_GAP_MERC)
    return {
        "id": cid,
        "routeId": "BASOETTA",
        "corridorKind": "main",
        "name": name,
        "color": "#3730A3",
        "singleTrack": False,
        "lengthM": round(total_m, 1),
        "merc": merc,
        "deepLaneRuns": [
            {"sign": -1, "merc": lane_neg},
            {"sign": 1, "merc": lane_pos},
        ],
        "deepRuns": [merc],
        "cumM": cum_m,
    }


def stitch_osm_basoetta(osm_data: dict) -> tuple[list[tuple[float, float]], list[tuple[float, float]]]:
    """
    Stitch OSM relation 17675694 (Bandara Soekarno Hatta -> Duri -> BNI City -> Manggarai -> Bogor)
    into two clean connected corridors meeting at Duri (DU):
      1. airport_coords: BST -> BPR -> RW -> DU
      2. inner_coords:   DU -> SUDB -> MRI -> BOO
    """
    els = osm_data["elements"]
    rel = next(e for e in els if e["type"] == "relation" and e["id"] == 17675694)
    ways = {e["id"]: e for e in els if e["type"] == "way"}
    nodes = {e["id"]: e for e in els if e["type"] == "node"}

    way_ids = [m["ref"] for m in rel["members"] if m["type"] == "way" and m.get("role", "") in ("", "forward", "backward")]
    # Walk ways in relation order, flipping individual ways to chain end-to-end
    coords: list[tuple[float, float]] = []
    for wid in way_ids:
        w = ways.get(wid)
        if not w or len(w.get("nodes", [])) < 2:
            continue
        seg = [(nodes[nid]["lon"], nodes[nid]["lat"]) for nid in w["nodes"] if nid in nodes]
        if len(seg) < 2:
            continue
        if not coords:
            # Orient first segment so it starts closer to BST
            d0 = haversine_m(seg[0][1], seg[0][0], BST_LAT, BST_LON)
            d1 = haversine_m(seg[-1][1], seg[-1][0], BST_LAT, BST_LON)
            if d1 < d0:
                seg.reverse()
            coords.extend(seg)
        else:
            last = coords[-1]
            d0 = haversine_m(last[1], last[0], seg[0][1], seg[0][0])
            d1 = haversine_m(last[1], last[0], seg[-1][1], seg[-1][0])
            if d1 < d0:
                seg.reverse()
            # Skip tiny duplicate point
            if haversine_m(last[1], last[0], seg[0][1], seg[0][0]) < 2.0:
                coords.extend(seg[1:])
            else:
                coords.extend(seg)

    # Find Duri (DU) reversal vertex (closest point to DU_LAT, DU_LON)
    du_idx = min(
        range(len(coords)),
        key=lambda i: haversine_m(coords[i][1], coords[i][0], DU_LAT, DU_LON),
    )
    airport_coords = coords[: du_idx + 1]
    inner_coords = coords[du_idx:]
    return airport_coords, inner_coords


def extract_basoetta_trips(station_coords: dict[str, tuple[float, float]]) -> list[dict]:
    """
    Parse official GAPEKA 2026 Lampiran II Commuter Line BST tables.
    Note: In the PDF layout, each page can contain 1-3 tables with headers listed at the bottom
    in matching top-to-bottom order.
    """
    doc = pymupdf.open(str(PDF_PATH))
    trips: list[dict] = []

    for p in range(848, min(950, len(doc))):
        txt = doc[p].get_text("text")
        if "Commuter Line BST" not in txt:
            continue
        headers = list(BST_HEADER_RE.finditer(txt))
        if not headers:
            continue

        # Split page into table chunks by "No.\nStasiun dan Perhentian"
        table_chunks = re.split(r"No\.\s*\nStasiun dan Perhentian", txt)[1:]
        if len(table_chunks) != len(headers):
            # Fallback: pair up to min length
            pair_count = min(len(table_chunks), len(headers))
        else:
            pair_count = len(headers)

        for idx in range(pair_count):
            h_match = headers[idx]
            ka_num = h_match.group(1).upper()
            orig_code = h_match.group(2).upper()
            dest_code = h_match.group(3).upper()
            # Skip facultative (F) trips for regular daily baseline
            if ka_num.endswith("F"):
                continue

            chunk = table_chunks[idx]
            lines = [ln.strip() for ln in chunk.splitlines() if ln.strip()]
            # Parse rows: look for station lines ending with (CODE)
            raw_rows: list[tuple[str, int, int, bool]] = []
            i = 0
            while i < len(lines):
                m_st = STATION_CODE_RE.search(lines[i])
                if not m_st:
                    i += 1
                    continue
                code = m_st.group(1).upper()
                # Gather surrounding tokens for this row (up to next station code or max 6 lines)
                row_tokens = []
                # Sometimes time appears 1-3 lines BEFORE station name (see BST row on p.853!)
                if i >= 3 and TIME_RE.match(lines[i - 2]) and lines[i - 3] == "-":
                    row_tokens.extend(lines[i - 3 : i])
                j = i + 1
                while j < len(lines) and j < i + 7 and not STATION_CODE_RE.search(lines[j]):
                    if lines[j].startswith("KA "):
                        break
                    row_tokens.append(lines[j])
                    j += 1

                times = [parse_hms(tok) for tok in row_tokens if TIME_RE.match(tok)]
                is_ls = any(tok == "Ls" for tok in row_tokens)
                is_sb = any(tok in ("Sb", "Berh") for tok in row_tokens)

                if times and not is_ls:
                    if len(times) >= 2:
                        arr, dep = min(times[0], times[1]), max(times[0], times[1])
                    else:
                        arr = dep = times[0]
                    raw_rows.append((code, arr, dep, False))
                elif is_sb and not is_ls:
                    raw_rows.append((code, -1, -1, True))
                i = j

            if len(raw_rows) < 2:
                continue

            # Interpolate any Sb/Berh stops (e.g. SUDB) by geographic distance between neighbors
            resolved: list[tuple[str, int, int]] = []
            for r_i, (code, arr, dep, needs_interp) in enumerate(raw_rows):
                if not needs_interp:
                    resolved.append((code, arr, dep))
                else:
                    # Find previous and next timed rows
                    prev_i = next((k for k in range(r_i - 1, -1, -1) if not raw_rows[k][3]), None)
                    next_i = next((k for k in range(r_i + 1, len(raw_rows)) if not raw_rows[k][3]), None)
                    if prev_i is not None and next_i is not None:
                        p_code, _, p_dep, _ = raw_rows[prev_i]
                        n_code, n_arr, _, _ = raw_rows[next_i]
                        t_span = n_arr - p_dep
                        if t_span < 0:
                            t_span += 86400
                        frac = 0.5
                        if p_code in station_coords and code in station_coords and n_code in station_coords:
                            d1 = haversine_m(*station_coords[p_code], *station_coords[code])
                            d2 = haversine_m(*station_coords[code], *station_coords[n_code])
                            if d1 + d2 > 10:
                                frac = max(0.15, min(0.85, d1 / (d1 + d2)))
                        est_arr = int(round(p_dep + t_span * frac))
                        resolved.append((code, est_arr, est_arr + 60))

            if len(resolved) < 2:
                continue

            # Handle midnight rollover
            fixed: list[tuple[str, int, int]] = []
            prev_t = -1
            for code, arr, dep in resolved:
                if prev_t >= 0 and arr < prev_t - 3600:
                    arr += 86400
                    dep += 86400
                if dep < arr:
                    dep = arr
                fixed.append((code, arr, dep))
                prev_t = dep

            if len(fixed) < 2:
                continue
            actual_orig = fixed[0][0]
            actual_dest = fixed[-1][0]
            # Keep only complete Basoetta legs (endpoints must be MRI/BOO/DU/BST and distinct)
            if actual_orig == actual_dest:
                continue
            if actual_orig not in ("MRI", "BOO", "DU", "BST") or actual_dest not in ("MRI", "BOO", "DU", "BST"):
                continue

            headsign_map = {
                "BST": "Bandara Soekarno-Hatta",
                "MRI": "Manggarai",
                "DU": "Duri",
                "BOO": "Bogor",
            }
            headsign = headsign_map.get(actual_dest, actual_dest)
            trips.append({
                "num": ka_num,
                "orig": actual_orig,
                "dest": actual_dest,
                "headsign": headsign,
                "stops": fixed,
            })

    # Deduplicate by (orig, dest, firstDep) so page-wrap repeats never duplicate
    seen = set()
    uniq = []
    for tr in trips:
        key = (tr["orig"], tr["dest"], tr["stops"][0][2])
        if key in seen:
            continue
        seen.add(key)
        uniq.append(tr)

    # Stitch paired Duri-reversal legs into complete end-to-end Airport Rail trips:
    # e.g. KA 801 (MRI->DU) + KA 802 (DU->BST) => KA 801/802 (MRI->SUDB->DU->RW->BPR->BST)
    uniq.sort(key=lambda t: t["stops"][0][2])
    used = set()
    stitched: list[dict] = []
    for i, a in enumerate(uniq):
        if i in used:
            continue
        if a["dest"] == "DU":
            a_arr = a["stops"][-1][1]
            match_j = None
            best_gap = 15 * 60 + 1
            for j, b in enumerate(uniq):
                if j in used or j == i or b["orig"] != "DU":
                    continue
                if (a["orig"] == "BST") == (b["dest"] == "BST"):
                    continue
                gap = b["stops"][0][2] - a_arr
                if 0 <= gap < best_gap:
                    best_gap = gap
                    match_j = j
            if match_j is not None:
                b = uniq[match_j]
                used.add(i)
                used.add(match_j)
                du_stop = ("DU", a["stops"][-1][1], b["stops"][0][2])
                merged_stops = a["stops"][:-1] + [du_stop] + b["stops"][1:]
                # Ensure strictly valid >= 5 stops end-to-end (MRI/BOO <-> BST)
                if len(merged_stops) >= 5:
                    stitched.append({
                        "num": f"{a['num']}/{b['num']}",
                        "orig": a["orig"],
                        "dest": b["dest"],
                        "headsign": b["headsign"],
                        "stops": merged_stops,
                    })
    return stitched


def main():
    osm = json.loads(OSM_PATH.read_text(encoding="utf-8"))
    airport_coords, inner_coords = stitch_osm_basoetta(osm)

    c_airport = build_corridor("corridor-basoetta-airport", "KA Bandara · Duri–Bandara Soekarno-Hatta", airport_coords)
    c_inner = build_corridor("corridor-basoetta-inner", "KA Bandara · Bogor/Manggarai–Duri", inner_coords)

    # 1. Update corridors.json
    corridors_path = DATA_DIR / "corridors.json"
    corridors_data = json.loads(corridors_path.read_text(encoding="utf-8"))
    corridors_data["routes"]["BASOETTA"] = {
        "id": "BASOETTA",
        "name": "KA Bandara (Basoetta)",
        "color": "#3730A3",
    }
    corridors_data["corridors"] = [c for c in corridors_data["corridors"] if c.get("routeId") != "BASOETTA"]
    corridors_data["corridors"].extend([c_airport, c_inner])
    corridors_path.write_text(json.dumps(corridors_data, separators=(",", ":")), encoding="utf-8")

    # 2. Load stations.json & strip old BASOETTA references
    stations_path = DATA_DIR / "stations.json"
    stations_data = json.loads(stations_path.read_text(encoding="utf-8"))
    stations_data["stations"] = [s for s in stations_data["stations"] if s["id"] != "BST"]
    for s in stations_data["stations"]:
        s["routes"] = [r for r in s.get("routes", []) if r != "BASOETTA"]

    # Add BST station
    bst_mx, bst_my = to_merc(BST_LON, BST_LAT)
    stations_data["stations"].append({
        "id": "BST",
        "name": "BANDARA SOEKARNO-HATTA",
        "lon": round(BST_LON, 9),
        "lat": round(BST_LAT, 9),
        "mx": round(bst_mx, 9),
        "my": round(bst_my, 9),
        "routes": ["BASOETTA"],
        "calls": 0,
        "hasBoard": False,
    })

    station_coords = {s["id"]: (s["lat"], s["lon"]) for s in stations_data["stations"]}
    raw_trips = extract_basoetta_trips(station_coords)

    # Filter stops to known stations and count calls
    st_by_id = {s["id"]: s for s in stations_data["stations"]}
    valid_trips = []
    for tr in raw_trips:
        stops = [(c, a, d) for (c, a, d) in tr["stops"] if c in st_by_id]
        if len(stops) < 2:
            continue
        valid_trips.append({**tr, "stops": stops})
        for c, _, _ in stops:
            st = st_by_id[c]
            if "BASOETTA" not in st["routes"]:
                st["routes"].append("BASOETTA")
            st["calls"] = st.get("calls", 0) + 1

    stations_path.write_text(json.dumps(stations_data, separators=(",", ":")), encoding="utf-8")

    # 3. Update schedule.json
    schedule_path = DATA_DIR / "schedule.json"
    schedule_data = json.loads(schedule_path.read_text(encoding="utf-8"))
    schedule_data["trips"] = [tr for tr in schedule_data["trips"] if tr.get("r") != "BASOETTA"]
    schedule_data["stationIds"] = [sid for sid in schedule_data["stationIds"] if sid != "BST"]
    schedule_data["stationIds"].append("BST")

    assert schedule_data["stationIds"] == [s["id"] for s in stations_data["stations"]], "stationIds mismatch!"
    station_idx_map = {sid: idx for idx, sid in enumerate(schedule_data["stationIds"])}

    compact_trips = []
    for tr in valid_trips:
        dir_id = 0 if tr["dest"] == "BST" or (tr["orig"] in ("MRI", "BOO") and tr["dest"] == "DU") else 1
        compact_trips.append({
            "id": f"BST_{tr['num']}",
            "num": tr["num"],
            "r": "BASOETTA",
            "d": dir_id,
            "h": tr["headsign"],
            "s": [[station_idx_map[c], a, d] for (c, a, d) in tr["stops"]],
        })

    schedule_data["trips"].extend(compact_trips)
    schedule_path.write_text(json.dumps(schedule_data, separators=(",", ":")), encoding="utf-8")

    print("Commuter Line Basoetta (GAPEKA 2026) merged successfully:")
    print(f"  Airport corridor (BST<->DU): {c_airport['lengthM']/1000:.2f} km")
    print(f"  Inner corridor (DU<->BOO):   {c_inner['lengthM']/1000:.2f} km")
    print(f"  Official GAPEKA 2026 trips:  {len(compact_trips)}")
    print(f"  Stations served: {[s['id'] for s in stations_data['stations'] if 'BASOETTA' in s['routes']]}")
    print(f"  Total stations: {len(stations_data['stations'])}, Total trips: {len(schedule_data['trips'])}")


if __name__ == "__main__":
    main()
