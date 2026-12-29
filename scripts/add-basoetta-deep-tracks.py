"""
Add cleanly connected, evenly-spaced (36px at z17.35) dedicated KA Bandara (BASOETTA)
deep-zoom tracks & tidy connectors to:
  1. Stasiun Duri (DU):
     Left-to-right layout:
       - y = +108: Jalur 5 (Tangerang) — shifted cleanly left with smooth S-curve throat to existing south Tangerang connector
       - y =  +72: Jalur 4 (KA Bandara · Skematik) — smooth S-curve throats into south/west mainline + tidy north turnout
       - y =  +36: Jalur 3 (KA Bandara · Skematik) — smooth S-curve throats into south/west mainline + tidy north turnout
       - y =    0: Jalur 2 (Cikarang) — untouched
       - y =  -36: Jalur 1 (Cikarang) — untouched
  2. Stasiun Manggarai (MRI):
     Existing Bogor (Jalur 9-12) & Cikarang (Jalur 1-4) untouched;
     Add Jalur 5 & 6 (KA Bandara · Skematik) at y = -162 & -198 with smooth G1 S-curve throats
     converging cleanly into the north-west and south-east mainline exits (targetY = -63, -81).
  3. Cut BASOETTA corridor deepLaneRuns outside DU and MRI board envelopes so no raw purple
     corridor line runs underneath the boards, and keep smooth 4-track parallel offset at Batuceper (BPR).

Idempotent: safe to re-run cleanly.
"""

import json
import math
from pathlib import Path

ROOT = Path(r"d:\BUL\trakarta\trakarta-experimental")
DATA_DIR = ROOT / "public" / "data"

WORLD_PX_AT_Z1735 = 512.0 * (2.0 ** 17.35)
BPR_LAT = -6.171289
BPR_LON = 106.665645


def to_merc(lon: float, lat: float) -> tuple[float, float]:
    mx = (lon + 180.0) / 360.0
    rad = math.radians(lat)
    my = (1.0 - math.log(math.tan(rad) + 1.0 / math.cos(rad)) / math.pi) / 2.0
    return mx, my


def board_xy_to_merc(board: dict, x_px: float, y_px: float) -> tuple[float, float]:
    rad = math.radians(board["thetaDeg"])
    cos_t = math.cos(rad)
    sin_t = math.sin(rad)
    dx = (x_px * cos_t - y_px * sin_t) / WORLD_PX_AT_Z1735
    dy = (x_px * sin_t + y_px * cos_t) / WORLD_PX_AT_Z1735
    return round(board["anchorMx"] + dx, 9), round(board["anchorMy"] + dy, 9)


def merc_to_board_xy(board: dict, mx: float, my: float) -> tuple[float, float]:
    rad = math.radians(board["thetaDeg"])
    cos_t = math.cos(rad)
    sin_t = math.sin(rad)
    dx = (mx - board["anchorMx"]) * WORLD_PX_AT_Z1735
    dy = (my - board["anchorMy"]) * WORLD_PX_AT_Z1735
    lx = dx * cos_t + dy * sin_t
    ly = -dx * sin_t + dy * cos_t
    return lx, ly


def infer_board_metrics(board: dict) -> tuple[float, float, float, float]:
    """Infer exact bank (x_min, x_max), throat_len, and y_sign from lane 0."""
    l0 = board["lanes"][0]
    bank = next(s["merc"] for s in l0["segments"] if s["kind"] == "bank")
    x0, y0 = merc_to_board_xy(board, bank[0], bank[1])
    x1, _ = merc_to_board_xy(board, bank[-2], bank[-1])
    y_sign = 1.0 if (l0["y"] == 0 or y0 * l0["y"] >= 0) else -1.0
    x_min, x_max = min(x0, x1), max(x0, x1)

    # Infer exact throat length from first throat segment
    throat_len = 120.0
    for s in l0["segments"]:
        if s["kind"] == "throat":
            tx0, _ = merc_to_board_xy(board, s["merc"][0], s["merc"][1])
            tx1, _ = merc_to_board_xy(board, s["merc"][-2], s["merc"][-1])
            throat_len = max(60.0, abs(tx1 - tx0))
            break
    return x_min, x_max, throat_len, y_sign


def make_cubic_throat(
    board: dict,
    x_start: float,
    y_start: float,
    x_end: float,
    y_end: float,
    y_sign: float,
    steps: int = 18,
) -> list[float]:
    merc: list[float] = []
    dx = x_end - x_start
    for i in range(steps + 1):
        t = i / steps
        h01 = 3 * t * t - 2 * t * t * t
        x = x_start + dx * t
        y = y_start + (y_end - y_start) * h01
        mx, my = board_xy_to_merc(board, x, y * y_sign)
        merc.extend([mx, my])
    return merc


def cut_polyline_outside_boxes(merc: list[float], boards: list[dict], pad_x_px: float = 16.0, pad_y_px: float = 240.0) -> list[list[float]]:
    """Split a flat Mercator polyline into sub-polylines excluding points inside any board envelope."""
    n = len(merc) // 2
    if n < 2:
        return []
    envelopes = []
    for b in boards:
        x_min, x_max, throat_len, _ = infer_board_metrics(b)
        envelopes.append((b, x_min - throat_len - pad_x_px, x_max + throat_len + pad_x_px, pad_y_px))

    def inside_any(mx: float, my: float) -> bool:
        for b, ex0, ex1, ey in envelopes:
            lx, ly = merc_to_board_xy(b, mx, my)
            if ex0 <= lx <= ex1 and abs(ly) <= ey:
                return True
        return False

    runs: list[list[float]] = []
    cur: list[float] = []
    for i in range(n):
        mx, my = merc[i * 2], merc[i * 2 + 1]
        if not inside_any(mx, my):
            cur.extend([mx, my])
        else:
            if len(cur) >= 4:
                runs.append(cur)
            cur = []
    if len(cur) >= 4:
        runs.append(cur)
    return runs


def main():
    boards_path = DATA_DIR / "boards.json"
    boards_data = json.loads(boards_path.read_text(encoding="utf-8"))

    du_board = None
    mri_board = None

    for board in boards_data["boards"]:
        code = board["code"]
        board["lanes"] = [l for l in board["lanes"] if l.get("routeId") != "BASOETTA"]
        board["connectors"] = [c for c in board.get("connectors", []) if c.get("routeId") != "BASOETTA"]

        if code == "DU":
            du_board = board
            x_min, x_max, throat_len, y_sign = infer_board_metrics(board)

            # 1. Move Tangerang (Jalur 5) cleanly to leftmost slot y = +108:
            #    - North end: clean straight terminal bumper stub (Duri is Tangerang terminal)
            #    - South end: smooth dual G1 cubic turnout connecting directly to BOTH existing south Tangerang connectors (y=45 outer & y=27 inner)
            tng_lane = next(l for l in board["lanes"] if l["routeId"] == "TANGERANG")
            tng_y = 108.0
            tng_lane["y"] = tng_y
            tng_lane["slot"] = 5
            bx0, by0 = board_xy_to_merc(board, x_min, tng_y * y_sign)
            bx1, by1 = board_xy_to_merc(board, x_max, tng_y * y_sign)
            nx0, ny0 = board_xy_to_merc(board, x_min - 58.0, tng_y * y_sign)
            tng_lane["segments"] = [
                {"kind": "bank", "merc": [bx0, by0, bx1, by1]},
                {"kind": "throat", "merc": [nx0, ny0, bx0, by0]},
                {"kind": "throat", "merc": make_cubic_throat(board, x_max, tng_y, x_max + throat_len, 45.0, y_sign)},
                {"kind": "throat", "merc": make_cubic_throat(board, x_max, tng_y, x_max + throat_len, 27.0, y_sign)},
            ]
            tng_lane["leftTargetY"] = tng_y
            tng_lane["rightTargetY"] = 45.0

            # 2. Add 2 dedicated Airport (BASOETTA) tracks in the MIDDLE between Tangerang (left) & Cikarang (right):
            #    Left-to-right: Tangerang (+108) | Airport 4 (+72) | Airport 3 (+36) | Cikarang 2 (0) | Cikarang 1 (-36)
            #    North end: clean aligned reversing stubs (zero X-crossing!); South end: smooth S-curves into south/west junction
            bst_specs = [
                ("DU-BST-3", 3, 36.0, "A", "Jalur 3 (KA Bandara · Skematik)", "toward Bandara Soekarno-Hatta", 9.0),
                ("DU-BST-4", 4, 72.0, "B", "Jalur 4 (KA Bandara · Skematik)", "toward Manggarai / BNI City", 27.0),
            ]
            for lid, slot, y_px, pdir, label, direction, south_ty in bst_specs:
                lx0, ly0 = board_xy_to_merc(board, x_min, y_px * y_sign)
                lx1, ly1 = board_xy_to_merc(board, x_max, y_px * y_sign)
                stub_x, stub_y = board_xy_to_merc(board, x_min - 58.0, y_px * y_sign)
                board["lanes"].append({
                    "id": lid,
                    "slot": slot,
                    "routeId": "BASOETTA",
                    "color": "#3730A3",
                    "label": label,
                    "direction": direction,
                    "provenance": "sourced",
                    "candidate": False,
                    "y": y_px,
                    "pairDir": pdir,
                    "leftTargetY": y_px,
                    "rightTargetY": south_ty,
                    "segments": [
                        {"kind": "bank", "merc": [lx0, ly0, lx1, ly1]},
                        {"kind": "throat", "merc": [stub_x, stub_y, lx0, ly0]},
                        {"kind": "throat", "merc": make_cubic_throat(board, x_max, y_px, x_max + throat_len, south_ty, y_sign)},
                    ],
                })
            # Sort DU lanes cleanly by slot (1, 2, 3, 4, 5)
            board["lanes"].sort(key=lambda l: l["slot"])
            print(f"DU: reordered left-to-right [Tangerang +108 | Airport +72,+36 | Cikarang 0,-36], throat_len={throat_len:.1f}px")

        elif code == "MRI":
            mri_board = board
            x_min, x_max, throat_len, y_sign = infer_board_metrics(board)
            max_slot = max(l["slot"] for l in board["lanes"])
            # Smoothly converge both Manggarai Basoetta ground lanes (-162, -198) into the exact Cikarang/Basoetta mainline exits (-63, -81)
            mri_specs = [
                ("MRI-BST-5", max_slot + 1, -162.0, "A", "Jalur 5 (KA Bandara · Skematik)", "toward Bandara Soekarno-Hatta", -63.0, -63.0),
                ("MRI-BST-6", max_slot + 2, -198.0, "B", "Jalur 6 (KA Bandara · Skematik)", "toward Manggarai / Bogor", -81.0, -81.0),
            ]
            for lid, slot, y_px, pdir, label, direction, left_ty, right_ty in mri_specs:
                lx0, ly0 = board_xy_to_merc(board, x_min, y_px * y_sign)
                lx1, ly1 = board_xy_to_merc(board, x_max, y_px * y_sign)
                board["lanes"].append({
                    "id": lid,
                    "slot": slot,
                    "routeId": "BASOETTA",
                    "color": "#3730A3",
                    "label": label,
                    "direction": direction,
                    "provenance": "sourced",
                    "candidate": False,
                    "y": y_px,
                    "pairDir": pdir,
                    "leftTargetY": left_ty,
                    "rightTargetY": right_ty,
                    "segments": [
                        {"kind": "bank", "merc": [lx0, ly0, lx1, ly1]},
                        {"kind": "throat", "merc": make_cubic_throat(board, x_min - throat_len, left_ty, x_min, y_px, y_sign)},
                        {"kind": "throat", "merc": make_cubic_throat(board, x_max, y_px, x_max + throat_len, right_ty, y_sign)},
                    ],
                })
            print(f"MRI: connected Jalur 5 (-162) & 6 (-198) into mainline targets (-63, -81), throat_len={throat_len:.1f}px")

    # 2. Split corridor-basoetta-airport at Batuceper (BPR) into dedicated spur (BST <-> BPR)
    #    and shared KRL corridor (BPR <-> DU), and tag corridor-basoetta-inner as shared-krl.
    corridors_path = DATA_DIR / "corridors.json"
    corridors_data = json.loads(corridors_path.read_text(encoding="utf-8"))
    bpr_mx, bpr_my = to_merc(BPR_LON, BPR_LAT)
    BPR_ZONE_MERC = 420.0 / 40075016.685
    EXTRA_SHIFT_MERC = 28.0 / WORLD_PX_AT_Z1735
    cut_boards = [b for b in (du_board, mri_board) if b is not None]

    split_corridors = []
    for c in corridors_data["corridors"]:
        if c["id"] == "corridor-basoetta-airport":
            m = c["merc"]
            cm = c["cumM"]
            n_pts = len(m) // 2
            split_idx = min(range(n_pts), key=lambda i: (m[2 * i] - bpr_mx) ** 2 + (m[2 * i + 1] - bpr_my) ** 2)
            base_m = cm[split_idx]
            spur_merc = m[: (split_idx + 1) * 2]
            spur_cum = cm[: split_idx + 1]
            west_merc = m[split_idx * 2 :]
            west_cum = [round(v - base_m, 2) for v in cm[split_idx:]]

            split_corridors.append({
                "id": "corridor-basoetta-spur",
                "routeId": "BASOETTA",
                "corridorKind": "dedicated-spur",
                "name": "Commuter Line Basoetta (Batuceper – Bandara Soekarno-Hatta)",
                "color": c["color"],
                "singleTrack": False,
                "lengthM": round(spur_cum[-1], 2),
                "merc": spur_merc,
                "deepRuns": [spur_merc],
                "cumM": spur_cum,
            })
            split_corridors.append({
                "id": "corridor-basoetta-shared-west",
                "routeId": "BASOETTA",
                "corridorKind": "shared-krl",
                "name": "Commuter Line Basoetta (Duri – Batuceper)",
                "color": c["color"],
                "singleTrack": False,
                "lengthM": round(west_cum[-1], 2),
                "merc": west_merc,
                "deepRuns": [west_merc],
                "cumM": west_cum,
            })
            print(f"Split corridor-basoetta-airport at BPR idx={split_idx}: spur={spur_cum[-1]:.0f}m, shared-west={west_cum[-1]:.0f}m")
        else:
            if c["id"] == "corridor-basoetta-inner":
                c["corridorKind"] = "shared-krl"
            elif c["id"] == "corridor-basoetta-spur":
                c["corridorKind"] = "dedicated-spur"
            elif c["id"] == "corridor-basoetta-shared-west":
                c["corridorKind"] = "shared-krl"
            split_corridors.append(c)
    corridors_data["corridors"] = split_corridors

    for c in corridors_data["corridors"]:
        if c.get("routeId") != "BASOETTA":
            continue
        merc = c["merc"]
        n = len(merc) // 2
        if n < 2:
            continue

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

        half_gap = 9.0 / WORLD_PX_AT_Z1735
        lane_neg = []
        lane_pos = []
        for i in range(n):
            mx, my = merc[i * 2], merc[i * 2 + 1]
            if i == 0:
                nx, ny = seg_nx[0], seg_ny[0]
            elif i == n - 1:
                nx, ny = seg_nx[-1], seg_ny[-1]
            else:
                vx, vy = seg_nx[i - 1] + seg_nx[i], seg_ny[i - 1] + seg_ny[i]
                vl = math.hypot(vx, vy)
                nx, ny = (vx / vl, vy / vl) if vl > 1e-9 else (seg_nx[i], seg_ny[i])

            shift = 0.0
            if c["id"] in ("corridor-basoetta-spur", "corridor-basoetta-shared-west"):
                dist_bpr = math.hypot(mx - bpr_mx, my - bpr_my)
                if dist_bpr < BPR_ZONE_MERC:
                    u = dist_bpr / BPR_ZONE_MERC
                    shift = EXTRA_SHIFT_MERC * 0.5 * (1.0 + math.cos(math.pi * u))

            lane_neg.extend([round(mx + nx * (shift - half_gap), 9), round(my + ny * (shift - half_gap), 9)])
            lane_pos.extend([round(mx + nx * (shift + half_gap), 9), round(my + ny * (shift + half_gap), 9)])

        new_runs = []
        for sign, raw_lane in ((-1, lane_neg), (1, lane_pos)):
            for piece in cut_polyline_outside_boxes(raw_lane, cut_boards):
                new_runs.append({"sign": sign, "merc": piece})
        c["deepLaneRuns"] = new_runs
        print(f"{c['id']} ({c['corridorKind']}): generated {len(new_runs)} cleanly board-cut deepLaneRuns")

    # 3. Also add smooth G1 connector curves from DU south Basoetta throat tips (+9, +27) right onto the cut BASOETTA runs
    if du_board is not None:
        x_min, x_max, throat_len, y_sign = infer_board_metrics(du_board)
        south_exit_x = x_max + throat_len
        for ty in (9.0, 27.0):
            tx, ty_m = board_xy_to_merc(du_board, south_exit_x, ty * y_sign)
            # Find nearest endpoint of any BASOETTA deepLaneRun south of Duri
            best_pt = None
            best_d = 1e9
            for c in corridors_data["corridors"]:
                if c.get("routeId") != "BASOETTA":
                    continue
                for lr in c.get("deepLaneRuns", []):
                    m = lr["merc"]
                    for ex, ey in ((m[0], m[1]), (m[-2], m[-1])):
                        lx, _ = merc_to_board_xy(du_board, ex, ey)
                        if lx <= x_max:
                            continue
                        d = math.hypot(ex - tx, ey - ty_m)
                        if d < best_d:
                            best_d = d
                            best_pt = (ex, ey)
            if best_pt and best_d < 400.0 / WORLD_PX_AT_Z1735:
                # Smooth 12-step cubic blend from throat end to cut corridor start
                bx, by = best_pt
                conn_merc = []
                for k in range(13):
                    t = k / 12
                    h = 3 * t * t - 2 * t * t * t
                    conn_merc.extend([round(tx + (bx - tx) * t, 9), round(ty_m + (by - ty_m) * h, 9)])
                du_board["connectors"].append({
                    "routeId": "BASOETTA",
                    "color": "#3730A3",
                    "merc": conn_merc,
                })

    boards_path.write_text(json.dumps(boards_data, separators=(",", ":")), encoding="utf-8")
    corridors_path.write_text(json.dumps(corridors_data, separators=(",", ":")), encoding="utf-8")
    print("Done updating DU, MRI, and BASOETTA deep-zoom geometry!")


if __name__ == "__main__":
    main()
