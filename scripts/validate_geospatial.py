#!/usr/bin/env python3
"""Validate Trakarta GeoJSON research artifacts without asserting operational correctness."""
import json, pathlib, sys, math

ROOT = pathlib.Path(__file__).resolve().parents[1]
GEO = ROOT / "data" / "geospatial"
errors, report = [], []

def walk_coords(value):
    if isinstance(value, (list, tuple)):
        if len(value) >= 2 and all(isinstance(x, (int, float)) for x in value[:2]):
            yield value
        else:
            for item in value:
                yield from walk_coords(item)

for path in sorted(GEO.glob("*.geojson")):
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        errors.append(f"{path.name}: invalid JSON: {exc}")
        continue
    if data.get("type") != "FeatureCollection" or not isinstance(data.get("features"), list):
        errors.append(f"{path.name}: expected FeatureCollection")
        continue
    types, count = {}, 0
    for i, feature in enumerate(data["features"]):
        count += 1
        geom = feature.get("geometry")
        if geom is None:
            errors.append(f"{path.name}[{i}]: null geometry")
            continue
        typ = geom.get("type")
        types[typ] = types.get(typ, 0) + 1
        coords = list(walk_coords(geom.get("coordinates")))
        if not coords:
            errors.append(f"{path.name}[{i}]: no coordinates")
        for c in coords:
            lon, lat = c[0], c[1]
            if not (-180 <= lon <= 180 and -90 <= lat <= 90):
                errors.append(f"{path.name}[{i}]: coordinate outside WGS84 range")
                break
    report.append({"file": path.name, "features": count, "geometry_types": types})
print(json.dumps({"files_checked": len(report), "reports": report, "errors": errors}, indent=2))
sys.exit(1 if errors else 0)
