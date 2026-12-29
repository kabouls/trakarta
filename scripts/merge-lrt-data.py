"""
Merge LRT Jabodebek (Cibubur Line + Bekasi Line) and LRT Jakarta (Lin Selatan)
from OpenStreetMap relations (16036440, 16079479, 10693160) + published headway
timetables into Trakarta v2 public/data/{corridors,stations,schedule}.json.

Idempotent: strips any previous LRT_CB / LRT_BK / LRT_JKT entries before re-inserting.
"""

import json
import math
from pathlib import Path

ROOT = Path(r"d:\BUL\trakarta\trakarta-experimental")
DATA_DIR = ROOT / "public" / "data"
OSM_PATH = Path(r"C:\Users\iputr\.gemini\antigravity\brain\c8dfec21-80a8-4e29-ae90-5b8935537422\scratch\osm_lrt.json")

WORLD_PX_AT_Z1735 = 512.0 * (2.0 ** 17.35)
DEEP_TRACK_HALF_GAP_MERC = 7.0 / WORLD_PX_AT_Z1735

LRT_ROUTES = {"LRT_CB", "LRT_BK", "LRT_JKT"}

# Shared LRT Jabodebek Trunk (Dukuh Atas -> Cawang)
JB_TRUNK = [
    ("LRT_DKA", "DUKUH ATAS (LRT)", -6.204851, 106.825525, 0),
    ("LRT_STB", "SETIABUDI (LRT)",  -6.209343, 106.830218, 120),
    ("LRT_RSD", "RASUNA SAID",      -6.221645, 106.832220, 150),
    ("LRT_KNG", "KUNINGAN",         -6.228787, 106.833182, 120),
    ("LRT_PNC", "PANCORAN",         -6.242158, 106.838513, 150),
    ("LRT_CKK", "CIKOKO",           -6.243487, 106.857072, 180),
    ("LRT_CLW", "CILIWUNG",         -6.243464, 106.863970, 120),
    ("LRT_CWG", "CAWANG (LRT)",     -6.245926, 106.871223, 120),
]

# Cibubur Branch (after Cawang)
CB_BRANCH = [
    ("LRT_TMI", "TMII",             -6.292911, 106.880543, 360),
    ("LRT_KPR", "KAMPUNG RAMBUTAN", -6.309552, 106.884358, 180),
    ("LRT_CRC", "CIRACAS",          -6.323768, 106.886616, 180),
    ("LRT_HJM", "HARJAMUKTI",       -6.373896, 106.895652, 360),
]

# Bekasi Branch (after Cawang)
BK_BRANCH = [
    ("LRT_HLM", "HALIM",            -6.245877, 106.887297, 180),
    ("LRT_JTB", "JATIBENING BARU",  -6.257743, 106.927915, 300),
    ("LRT_CK1", "CIKUNIR 1",        -6.256617, 106.951854, 210),
    ("LRT_CK2", "CIKUNIR 2",        -6.254680, 106.963180, 150),
    ("LRT_BKB", "BEKASI BARAT",     -6.252968, 106.990413, 240),
    ("LRT_JTM", "JATIMULYA",        -6.264126, 107.021665, 270),
]

# LRT Jakarta (Kelapa Gading / Pegangsaan Dua -> Velodrome -> Manggarai)
LRT_JKT_STATIONS = [
    ("LRJ_PGD", "PEGANGSAAN DUA",     -6.157430, 106.914284, 0),
    ("LRJ_BVU", "BOULEVARD UTARA",    -6.159623, 106.905858, 150),
    ("LRJ_BVS", "BOULEVARD SELATAN",  -6.169414, 106.899712, 150),
    ("LRJ_PLM", "PULOMAS",            -6.177389, 106.893329, 150),
    ("LRJ_EQS", "EQUESTRIAN",         -6.183740, 106.891308, 120),
    ("LRJ_VLD", "VELODROME",          -6.192318, 106.891173, 150),
    ("LRJ_RWM", "RAWAMANGUN",         -6.193079, 106.882179, 150),
    ("LRJ_PRM", "PRAMUKA",            -6.192016, 106.870505, 150),
    ("LRJ_MTR", "MATRAMAN (LRT)",     -6.195141, 106.859850, 150),
    ("LRJ_PRK", "PROKLAMASI",         -6.202231, 106.850007, 150),
    ("LRJ_MRI", "MANGGARAI (LRT)",    -6.208564, 106.845499, 150),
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


def stitch_osm_relation(osm_data: dict, rel_id: int, start_latlon: tuple[float, float]) -> list[tuple[float, float]]:
    els = osm_data["elements"]
    rel = next(e for e in els if e["type"] == "relation" and e["id"] == rel_id)
    ways = {e["id"]: e for e in els if e["type"] == "way"}
    nodes = {e["id"]: e for e in els if e["type"] == "node"}

    way_ids = [m["ref"] for m in rel["members"] if m["type"] == "way" and m.get("role", "") in ("", "forward", "backward")]
    segments = [list(ways[wid]["nodes"]) for wid in way_ids if wid in ways and len(ways[wid].get("nodes", [])) >= 2]
    if not segments:
        raise RuntimeError(f"No track ways in relation {rel_id}")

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
    # Orient so coords[0] is closest to start_latlon
    d_start = (coords[0][1] - start_latlon[0]) ** 2 + (coords[0][0] - start_latlon[1]) ** 2
    d_end = (coords[-1][1] - start_latlon[0]) ** 2 + (coords[-1][0] - start_latlon[1]) ** 2
    if d_end < d_start:
        coords.reverse()
    return coords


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


def build_corridor(cid: str, route_id: str, name: str, color: str, coords: list[tuple[float, float]]) -> dict:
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
        "routeId": route_id,
        "corridorKind": "elevated",
        "name": name,
        "color": color,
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


def gen_headway_departures(start_sec: int, end_sec: int, peak_sec: int, offpeak_sec: int) -> list[int]:
    deps = []
    t = start_sec
    while t <= end_sec:
        deps.append(t)
        is_peak = (6 * 3600 <= t < 9 * 3600) or (16 * 3600 <= t < 20 * 3600)
        t += peak_sec if is_peak else offpeak_sec
    return deps


def build_line_trips(
    route_id: str,
    prefix: str,
    stations_seq: list[tuple[str, str, float, float, int]],
    departures: list[int],
    station_idx_map: dict[str, int],
    fwd_headsign: str,
    rev_headsign: str,
    rev_offset_sec: int,
    dwell_sec: int = 30,
) -> list[dict]:
    trips = []
    for idx, dep_sec in enumerate(departures):
        # Forward
        t_cur = dep_sec
        stops_f = []
        for s_i, (st_id, _, _, _, hop_s) in enumerate(stations_seq):
            if s_i == 0:
                stops_f.append([station_idx_map[st_id], t_cur, t_cur])
            else:
                arr = t_cur + hop_s
                dep = arr if s_i == len(stations_seq) - 1 else arr + dwell_sec
                stops_f.append([station_idx_map[st_id], arr, dep])
                t_cur = dep
        trips.append({
            "id": f"{route_id}_F_{1001 + idx}",
            "num": f"{prefix}-{1001 + idx}",
            "r": route_id,
            "d": 0,
            "h": fwd_headsign,
            "s": stops_f,
        })

        # Reverse
        t_cur = dep_sec + rev_offset_sec
        stops_r = []
        rev = list(reversed(stations_seq))
        for s_i, (st_id, _, _, _, _) in enumerate(rev):
            if s_i == 0:
                stops_r.append([station_idx_map[st_id], t_cur, t_cur])
            else:
                hop_s = rev[s_i - 1][4]
                arr = t_cur + hop_s
                dep = arr if s_i == len(rev) - 1 else arr + dwell_sec
                stops_r.append([station_idx_map[st_id], arr, dep])
                t_cur = dep
        trips.append({
            "id": f"{route_id}_R_{2001 + idx}",
            "num": f"{prefix}-{2001 + idx}",
            "r": route_id,
            "d": 1,
            "h": rev_headsign,
            "s": stops_r,
        })
    return trips


def main():
    osm = json.loads(OSM_PATH.read_text(encoding="utf-8"))

    cb_coords = stitch_osm_relation(osm, 16036440, (-6.204851, 106.825525))
    bk_coords = stitch_osm_relation(osm, 16079479, (-6.204851, 106.825525))
    jkt_coords = stitch_osm_relation(osm, 10693160, (-6.157430, 106.914284))

    corridor_cb = build_corridor("corridor-lrt-cb", "LRT_CB", "LRT Jabodebek · Cibubur", "#0284C7", cb_coords)
    corridor_bk = build_corridor("corridor-lrt-bk", "LRT_BK", "LRT Jabodebek · Bekasi", "#0D9488", bk_coords)
    corridor_jkt = build_corridor("corridor-lrt-jkt", "LRT_JKT", "LRT Jakarta · Lin Selatan", "#EA580C", jkt_coords)

    # 1. Update corridors.json
    corridors_path = DATA_DIR / "corridors.json"
    corridors_data = json.loads(corridors_path.read_text(encoding="utf-8"))
    corridors_data["routes"]["LRT_CB"] = {"id": "LRT_CB", "name": "LRT Cibubur", "color": "#0284C7"}
    corridors_data["routes"]["LRT_BK"] = {"id": "LRT_BK", "name": "LRT Bekasi", "color": "#0D9488"}
    corridors_data["routes"]["LRT_JKT"] = {"id": "LRT_JKT", "name": "LRT Jakarta", "color": "#EA580C"}
    corridors_data["corridors"] = [c for c in corridors_data["corridors"] if c.get("routeId") not in LRT_ROUTES]
    corridors_data["corridors"].extend([corridor_cb, corridor_bk, corridor_jkt])
    corridors_path.write_text(json.dumps(corridors_data, separators=(",", ":")), encoding="utf-8")

    # 2. Departures
    cb_deps = gen_headway_departures(5 * 3600 + 25 * 60, 22 * 3600 + 25 * 60, 480, 900)  # 8m peak / 15m off
    bk_deps = gen_headway_departures(5 * 3600 + 21 * 60, 22 * 3600 + 21 * 60, 480, 900)  # offset 4m on shared trunk
    jkt_deps = gen_headway_departures(5 * 3600 + 30 * 60, 23 * 3600 + 30 * 60, 300, 600) # 5m peak / 10m off

    # 3. Update stations.json
    stations_path = DATA_DIR / "stations.json"
    stations_data = json.loads(stations_path.read_text(encoding="utf-8"))
    stations_data["stations"] = [
        s for s in stations_data["stations"] if not any(r in LRT_ROUTES for r in s.get("routes", []))
    ]

    lrt_station_entries = []
    for st_id, name, lat, lon, _ in JB_TRUNK:
        lrt_station_entries.append((st_id, name, lat, lon, ["LRT_CB", "LRT_BK"], (len(cb_deps) + len(bk_deps)) * 2))
    for st_id, name, lat, lon, _ in CB_BRANCH:
        lrt_station_entries.append((st_id, name, lat, lon, ["LRT_CB"], len(cb_deps) * 2))
    for st_id, name, lat, lon, _ in BK_BRANCH:
        lrt_station_entries.append((st_id, name, lat, lon, ["LRT_BK"], len(bk_deps) * 2))
    for st_id, name, lat, lon, _ in LRT_JKT_STATIONS:
        lrt_station_entries.append((st_id, name, lat, lon, ["LRT_JKT"], len(jkt_deps) * 2))

    lrt_id_set = {x[0] for x in lrt_station_entries}
    for st_id, name, lat, lon, routes, calls in lrt_station_entries:
        mx, my = to_merc(lon, lat)
        stations_data["stations"].append({
            "id": st_id,
            "name": name,
            "lon": round(lon, 9),
            "lat": round(lat, 9),
            "mx": round(mx, 9),
            "my": round(my, 9),
            "routes": routes,
            "calls": calls,
            "hasBoard": False,
        })
    stations_path.write_text(json.dumps(stations_data, separators=(",", ":")), encoding="utf-8")

    # 4. Update schedule.json
    schedule_path = DATA_DIR / "schedule.json"
    schedule_data = json.loads(schedule_path.read_text(encoding="utf-8"))
    schedule_data["trips"] = [tr for tr in schedule_data["trips"] if tr.get("r") not in LRT_ROUTES]
    schedule_data["stationIds"] = [sid for sid in schedule_data["stationIds"] if sid not in lrt_id_set]

    station_idx_map = {sid: idx for idx, sid in enumerate(schedule_data["stationIds"])}
    for st_id, *_ in lrt_station_entries:
        station_idx_map[st_id] = len(schedule_data["stationIds"])
        schedule_data["stationIds"].append(st_id)

    assert schedule_data["stationIds"] == [s["id"] for s in stations_data["stations"]], "stationIds mismatch!"

    cb_trips = build_line_trips("LRT_CB", "CB", JB_TRUNK + CB_BRANCH, cb_deps, station_idx_map, "Harjamukti", "Dukuh Atas", 180)
    bk_trips = build_line_trips("LRT_BK", "BK", JB_TRUNK + BK_BRANCH, bk_deps, station_idx_map, "Jatimulya", "Dukuh Atas", 210)
    jkt_trips = build_line_trips("LRT_JKT", "LRTJ", LRT_JKT_STATIONS, jkt_deps, station_idx_map, "Manggarai", "Pegangsaan Dua", 150)

    schedule_data["trips"].extend(cb_trips)
    schedule_data["trips"].extend(bk_trips)
    schedule_data["trips"].extend(jkt_trips)
    schedule_path.write_text(json.dumps(schedule_data, separators=(",", ":")), encoding="utf-8")

    print("LRT Jabodebek + LRT Jakarta merged successfully:")
    print(f"  LRT_CB:  {corridor_cb['lengthM']/1000:.2f} km, {len(cb_trips)} trips")
    print(f"  LRT_BK:  {corridor_bk['lengthM']/1000:.2f} km, {len(bk_trips)} trips")
    print(f"  LRT_JKT: {corridor_jkt['lengthM']/1000:.2f} km, {len(jkt_trips)} trips")
    print(f"  Total stations: {len(stations_data['stations'])} (+{len(lrt_station_entries)} LRT)")
    print(f"  Total trips:    {len(schedule_data['trips'])}")


if __name__ == "__main__":
    main()
