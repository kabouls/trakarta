"""
Merge MRT Jakarta (Lin Utara-Selatan: Lebak Bulus <-> Bundaran HI)
from OpenStreetMap relation 9677669 + PT MRT Jakarta published headway timetable
into Trakarta v2 public/data/{corridors,stations,schedule}.json.

Idempotent: strips any previous MRT_NS entries before re-inserting.
"""

import json
import math
from pathlib import Path

ROOT = Path(r"d:\BUL\trakarta\trakarta-experimental")
DATA_DIR = ROOT / "public" / "data"
OSM_PATH = Path(r"C:\Users\iputr\.gemini\antigravity\brain\c8dfec21-80a8-4e29-ae90-5b8935537422\scratch\osm_mrt_ns.json")

EARTH_CIRC_M = 40075016.685
WORLD_PX_AT_Z1735 = 512.0 * (2.0 ** 17.35)
DEEP_TRACK_HALF_GAP_MERC = 7.5 / WORLD_PX_AT_Z1735  # clean double-track separation in deep zoom

# Ordered South -> North (Lebak Bulus -> Bundaran HI)
# Travel times (seconds) between consecutive stations match PT MRT Jakarta published timetable (~29-30 min end-to-end)
MRT_STATIONS = [
    ("MRT_LBB", "LEBAK BULUS",       -6.289274, 106.774935, 0,    False),
    ("MRT_FTM", "FATMAWATI",         -6.292451, 106.792464, 180,  False),
    ("MRT_CPR", "CIPETE RAYA",       -6.278360, 106.797316, 180,  False),
    ("MRT_HJN", "HAJI NAWI",         -6.266695, 106.797326, 120,  False),
    ("MRT_BLA", "BLOK A",            -6.255779, 106.797140, 120,  False),
    ("MRT_BLM", "BLOK M",            -6.244464, 106.798133, 180,  False),
    ("MRT_ASN", "ASEAN",             -6.238774, 106.798446, 120,  False),
    ("MRT_SNY", "SENAYAN",           -6.226734, 106.802493, 120,  True),
    ("MRT_IST", "ISTORA",            -6.222390, 106.808623, 120,  True),
    ("MRT_BNH", "BENDUNGAN HILIR",   -6.215026, 106.817948, 120,  True),
    ("MRT_STB", "SETIABUDI",         -6.209065, 106.821695, 120,  True),
    ("MRT_DKA", "DUKUH ATAS BNI",    -6.200796, 106.822788, 180,  True),
    ("MRT_BHI", "BUNDARAN HI",       -6.191515, 106.822978, 180,  True),
]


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


def stitch_osm_relation(osm_data: dict, rel_id: int) -> list[tuple[float, float]]:
    els = osm_data["elements"]
    rel = next(e for e in els if e["type"] == "relation" and e["id"] == rel_id)
    ways = {e["id"]: e for e in els if e["type"] == "way"}
    nodes = {e["id"]: e for e in els if e["type"] == "node"}

    way_ids = [m["ref"] for m in rel["members"] if m["type"] == "way" and m.get("role", "") in ("", "forward", "backward")]
    segments: list[list[int]] = []
    for wid in way_ids:
        w = ways.get(wid)
        if w and len(w.get("nodes", [])) >= 2:
            segments.append(list(w["nodes"]))

    if not segments:
        raise RuntimeError(f"No track ways found in relation {rel_id}")

    # Stitch ways end-to-end by shared node IDs (or nearest endpoint)
    chain = list(segments[0])
    remaining = segments[1:]
    while remaining:
        matched = False
        for i, seg in enumerate(remaining):
            if seg[0] == chain[-1]:
                chain.extend(seg[1:])
                remaining.pop(i)
                matched = True
                break
            if seg[-1] == chain[-1]:
                chain.extend(reversed(seg[:-1]))
                remaining.pop(i)
                matched = True
                break
            if seg[-1] == chain[0]:
                chain = seg[:-1] + chain
                remaining.pop(i)
                matched = True
                break
            if seg[0] == chain[0]:
                chain = list(reversed(seg[1:])) + chain
                remaining.pop(i)
                matched = True
                break
        if not matched:
            # Nearest endpoint fallback
            end_n = nodes[chain[-1]]
            best_i, best_rev, best_d = 0, False, 1e18
            for i, seg in enumerate(remaining):
                n0, n1 = nodes[seg[0]], nodes[seg[-1]]
                d0 = (n0["lat"] - end_n["lat"]) ** 2 + (n0["lon"] - end_n["lon"]) ** 2
                d1 = (n1["lat"] - end_n["lat"]) ** 2 + (n1["lon"] - end_n["lon"]) ** 2
                if d0 < best_d:
                    best_d, best_i, best_rev = d0, i, False
                if d1 < best_d:
                    best_d, best_i, best_rev = d1, i, True
            seg = remaining.pop(best_i)
            if best_rev:
                seg = list(reversed(seg))
            chain.extend(seg)

    coords = [(nodes[nid]["lon"], nodes[nid]["lat"]) for nid in chain if nid in nodes]
    # Ensure orientation is South -> North (Lebak Bulus -> Bundaran HI)
    if coords[0][1] > coords[-1][1]:
        coords.reverse()
    return coords


def offset_merc_polyline(merc: list[float], offset_merc: float) -> list[float]:
    n = len(merc) // 2
    if n < 2:
        return list(merc)
    seg_nx = []
    seg_ny = []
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
            mx = seg_nx[i - 1] + seg_nx[i]
            my = seg_ny[i - 1] + seg_ny[i]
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


def generate_mrt_departures() -> list[int]:
    """PT MRT Jakarta weekday headway: 05:00-23:30 WIB, 5-min peak (07:00-09:00, 17:00-19:00), 10-min off-peak."""
    deps = []
    t = 5 * 3600  # 05:00 WIB
    end = 23 * 3600 + 30 * 60  # 23:30 WIB
    while t <= end:
        deps.append(t)
        is_peak = (7 * 3600 <= t < 9 * 3600) or (17 * 3600 <= t < 19 * 3600)
        t += 300 if is_peak else 600
    return deps


def build_corridor_feature(cid: str, corridor_kind: str, name: str, coords: list[tuple[float, float]]) -> dict:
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
        "routeId": "MRT_NS",
        "corridorKind": corridor_kind,
        "name": name,
        "color": "#18181B",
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


def main():
    osm = json.loads(OSM_PATH.read_text(encoding="utf-8"))
    coords = stitch_osm_relation(osm, 9677669)

    # Split at the real-world MRT Jakarta tunnel portal (Jl. Sisingamangaraja, between ASEAN & Senayan)
    portal_lat, portal_lon = -6.2315, 106.7995
    portal_idx = min(
        range(len(coords)),
        key=lambda i: (coords[i][1] - portal_lat) ** 2 + (coords[i][0] - portal_lon) ** 2,
    )
    elevated_coords = coords[: portal_idx + 1]
    underground_coords = coords[portal_idx:]  # shares exact portal vertex for seamless junction

    mrt_elevated = build_corridor_feature(
        "corridor-mrt-ns-elevated",
        "elevated",
        "MRT Jakarta (Layang · Lebak Bulus–ASEAN)",
        elevated_coords,
    )
    mrt_underground = build_corridor_feature(
        "corridor-mrt-ns-underground",
        "underground",
        "MRT Jakarta (Bawah Tanah · Senayan–Bundaran HI)",
        underground_coords,
    )
    total_m = mrt_elevated["lengthM"] + mrt_underground["lengthM"]

    # 1. Update corridors.json
    corridors_path = DATA_DIR / "corridors.json"
    corridors_data = json.loads(corridors_path.read_text(encoding="utf-8"))
    corridors_data["routes"]["MRT_NS"] = {
        "id": "MRT_NS",
        "name": "MRT Jakarta",
        "color": "#18181B",
    }
    corridors_data["corridors"] = [c for c in corridors_data["corridors"] if c.get("routeId") != "MRT_NS"]
    corridors_data["corridors"].extend([mrt_elevated, mrt_underground])
    corridors_path.write_text(json.dumps(corridors_data, separators=(",", ":")), encoding="utf-8")

    # 2. Update stations.json
    stations_path = DATA_DIR / "stations.json"
    stations_data = json.loads(stations_path.read_text(encoding="utf-8"))
    stations_data["stations"] = [s for s in stations_data["stations"] if "MRT_NS" not in s.get("routes", [])]

    departures = generate_mrt_departures()
    total_calls_per_station = len(departures) * 2

    for st_id, name, lat, lon, _, _ in MRT_STATIONS:
        mx, my = to_merc(lon, lat)
        stations_data["stations"].append({
            "id": st_id,
            "name": name,
            "lon": round(lon, 9),
            "lat": round(lat, 9),
            "mx": round(mx, 9),
            "my": round(my, 9),
            "routes": ["MRT_NS"],
            "calls": total_calls_per_station,
            "hasBoard": False,
        })
    stations_path.write_text(json.dumps(stations_data, separators=(",", ":")), encoding="utf-8")

    # 3. Update schedule.json (align stationIds with stations.json order!)
    schedule_path = DATA_DIR / "schedule.json"
    schedule_data = json.loads(schedule_path.read_text(encoding="utf-8"))
    # Strip previous MRT_NS trips & stationIds
    mrt_id_set = {s[0] for s in MRT_STATIONS}
    schedule_data["trips"] = [tr for tr in schedule_data["trips"] if tr.get("r") != "MRT_NS"]
    schedule_data["stationIds"] = [sid for sid in schedule_data["stationIds"] if sid not in mrt_id_set]

    # Append MRT stationIds in exact stations.json order
    station_idx_map = {sid: idx for idx, sid in enumerate(schedule_data["stationIds"])}
    for st_id, *_ in MRT_STATIONS:
        station_idx_map[st_id] = len(schedule_data["stationIds"])
        schedule_data["stationIds"].append(st_id)

    # Sanity check: schedule.stationIds must match stations.json order!
    st_json_ids = [s["id"] for s in stations_data["stations"]]
    assert schedule_data["stationIds"] == st_json_ids, "stationIds order mismatch!"

    dwell = 30  # 30s standard MRT dwell
    # Build Northbound (Lebak Bulus -> Bundaran HI) and Southbound (Bundaran HI -> Lebak Bulus) trips
    mrt_trips = []
    for idx, dep_sec in enumerate(departures):
        # Direction 0: Lebak Bulus -> Bundaran HI
        t_cur = dep_sec
        stops_nb = []
        for s_i, (st_id, _, _, _, hop_s, _) in enumerate(MRT_STATIONS):
            if s_i == 0:
                stops_nb.append([station_idx_map[st_id], t_cur, t_cur])
            else:
                arr = t_cur + hop_s
                dep = arr if s_i == len(MRT_STATIONS) - 1 else arr + dwell
                stops_nb.append([station_idx_map[st_id], arr, dep])
                t_cur = dep
        num_nb = f"MRT-{1001 + idx}"
        mrt_trips.append({
            "id": f"MRT_NB_{1001 + idx}",
            "num": num_nb,
            "r": "MRT_NS",
            "d": 0,
            "h": "Bundaran HI",
            "s": stops_nb,
        })

        # Direction 1: Bundaran HI -> Lebak Bulus (offset by 2 min so trains cross cleanly mid-line)
        t_cur = dep_sec + 120
        stops_sb = []
        rev = list(reversed(MRT_STATIONS))
        for s_i, (st_id, _, _, _, _, _) in enumerate(rev):
            if s_i == 0:
                stops_sb.append([station_idx_map[st_id], t_cur, t_cur])
            else:
                # hop time from rev[s_i - 1] to rev[s_i] is stored on rev[s_i - 1]'s hop_s
                hop_s = rev[s_i - 1][4]
                arr = t_cur + hop_s
                dep = arr if s_i == len(rev) - 1 else arr + dwell
                stops_sb.append([station_idx_map[st_id], arr, dep])
                t_cur = dep
        num_sb = f"MRT-{2001 + idx}"
        mrt_trips.append({
            "id": f"MRT_SB_{2001 + idx}",
            "num": num_sb,
            "r": "MRT_NS",
            "d": 1,
            "h": "Lebak Bulus",
            "s": stops_sb,
        })

    schedule_data["trips"].extend(mrt_trips)
    schedule_path.write_text(json.dumps(schedule_data, separators=(",", ":")), encoding="utf-8")

    print(f"MRT Jakarta merged successfully:")
    print(f"  Corridor length: {total_m/1000:.2f} km ({len(coords)} OSM vertices)")
    print(f"  Stations: {len(MRT_STATIONS)} (total stations: {len(stations_data['stations'])})")
    print(f"  MRT Trips: {len(mrt_trips)} (total trips: {len(schedule_data['trips'])})")


if __name__ == "__main__":
    main()
