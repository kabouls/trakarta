#!/usr/bin/env python3
"""Reconcile GAPEKA terminal/segment times against GTFS stop_times.

This produces ranked candidates, not an assertion that either feed is authoritative.
The matching segment is the ordered pair in GAPEKA route_code, not necessarily the
full GTFS trip endpoints.
"""
from __future__ import annotations
import argparse, csv, io, json, zipfile
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

def read_csv_bytes(data: bytes):
    return list(csv.DictReader(io.StringIO(data.decode('utf-8-sig'))))

def minute(value: str) -> int:
    h, m, *_ = value.split(':')
    return int(h) * 60 + int(m)

def date_active(service_id: str, calendars: dict, exceptions: dict, effective: date):
    d = effective.strftime('%Y%m%d')
    if (service_id, d) in exceptions:
        return exceptions[(service_id, d)] == '1'
    c = calendars.get(service_id)
    if not c or not (c['start_date'] <= d <= c['end_date']):
        return False
    return c[effective.strftime('%A').lower()] == '1'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--gtfs', default=str(ROOT/'data/raw/krl_gtfs_v1.zip'))
    ap.add_argument('--gapeka', default=str(ROOT/'data/processed/gapeka_2026_daop1_services.csv'))
    ap.add_argument('--date', default='2026-12-01')
    ap.add_argument('--output', default=str(ROOT/'data/processed/gapeka_2026_gtfs_segment_reconciliation.csv'))
    ap.add_argument('--summary', default=str(ROOT/'data/processed/gapeka_2026_gtfs_segment_reconciliation.json'))
    args = ap.parse_args()
    effective = date.fromisoformat(args.date)
    with zipfile.ZipFile(args.gtfs) as z:
        trips = read_csv_bytes(z.read('trips.txt'))
        stop_times = read_csv_bytes(z.read('stop_times.txt'))
        stops = {r['stop_id']: r['stop_name'] for r in read_csv_bytes(z.read('stops.txt'))}
        calendars = {r['service_id']: r for r in read_csv_bytes(z.read('calendar.txt'))}
        exceptions = {(r['service_id'], r['date']): r['exception_type'] for r in read_csv_bytes(z.read('calendar_dates.txt'))}
    gapeka = list(csv.DictReader(open(args.gapeka, newline='', encoding='utf-8-sig')))
    trip_by_id = {r['trip_id']: r for r in trips}
    times_by_trip = defaultdict(list)
    for r in stop_times:
        times_by_trip[r['trip_id']].append(r)
    for tid in times_by_trip:
        times_by_trip[tid].sort(key=lambda r: int(r['stop_sequence']))

    # Index each trip's stop IDs to ordered sequence positions.
    trip_segments = {}
    for tid, seq in times_by_trip.items():
        trip_segments[tid] = {r['stop_id']: i for i, r in enumerate(seq)}

    output = []
    status_counts = Counter()
    route_status_counts = defaultdict(Counter)
    active_candidate_count = 0
    for g in gapeka:
        waypoints = g['route_code'].split('-')
        origin, dest = (waypoints[0], waypoints[-1]) if len(waypoints) >= 2 else ('', '')
        dep_target, arr_target = minute(g['departure_time']), minute(g['arrival_time'])
        candidates = []
        for tid, t in trip_by_id.items():
            if t['route_id'] not in {'BOGOR','CIKARANG','RANGKASBITUNG','TANGERANG','TANJUNGPRIUK'}:
                continue
            seq = times_by_trip[tid]
            idx = trip_segments[tid]
            if origin not in idx or dest not in idx or idx[origin] >= idx[dest]:
                continue
            a, b = seq[idx[origin]], seq[idx[dest]]
            dep_diff = minute(a['departure_time']) - dep_target
            arr_diff = minute(b['arrival_time']) - arr_target
            # Compare absolute differences; preserve signed offsets for diagnosis.
            score = abs(dep_diff) + abs(arr_diff)
            candidates.append((score, abs(dep_diff), abs(arr_diff), tid, t, a, b, seq, idx[dest]-idx[origin]+1))
        candidates.sort(key=lambda x: (x[0], x[1], x[2], x[3]))
        best = candidates[0] if candidates else None
        second = candidates[1] if len(candidates)>1 else None
        if len(waypoints) > 2:
            # Compound Cikarang route codes encode multiple legs/waypoints.
            # Do not flatten them into a false single-segment match.
            status = 'MULTI_SEGMENT_ROUTE_REQUIRES_COMPOSITE_MATCH'
            fields = {}
        elif not best:
            status = 'NO_ORDERED_SEGMENT_MATCH'
            fields = {}
        else:
            score, dd, ad, tid, t, a, b, seq, segment_stops = best
            active = date_active(t['service_id'], calendars, exceptions, effective)
            active_candidate_count += int(active)
            if dd <= 2 and ad <= 2:
                status = 'TIME_MATCH_WITHIN_2_MIN'
            elif dd <= 5 and ad <= 5:
                status = 'TIME_CLOSE_WITHIN_5_MIN'
            elif dd <= 15 and ad <= 15:
                status = 'TIME_CANDIDATE_WITHIN_15_MIN'
            else:
                status = 'SEGMENT_FOUND_TIME_MISMATCH'
            if second and second[0] == score:
                status = 'AMBIGUOUS_TOP_CANDIDATES'
            fields = {
                'gtfs_trip_id_candidate': tid,
                'gtfs_route_id': t['route_id'],
                'gtfs_service_id': t['service_id'],
                'gtfs_service_active_on_effective_date': str(active).lower(),
                'gtfs_headsign': t['trip_headsign'],
                'gtfs_origin_departure': a['departure_time'],
                'gtfs_destination_arrival': b['arrival_time'],
                'departure_difference_minutes': dd if minute(a['departure_time']) >= dep_target else -dd,
                'arrival_difference_minutes': ad if minute(b['arrival_time']) >= arr_target else -ad,
                'combined_absolute_difference_minutes': score,
                'segment_stop_count_including_endpoints': segment_stops,
                'gtfs_trip_stop_count': len(seq),
                'gtfs_first_stop_id': seq[0]['stop_id'],
                'gtfs_last_stop_id': seq[-1]['stop_id'],
                'gtfs_second_candidate_trip_id': second[3] if second else '',
                'gtfs_second_candidate_score_minutes': second[0] if second else '',
            }
        row = {
            'gapeka_train_number': g['train_number'],
            'service_type': g['service_type'],
            'route_name': g['route_name'],
            'route_code_segment': g['route_code'],
            'route_code_waypoint_count': len(waypoints),
            'segment_origin_stop_id': origin,
            'segment_origin_name': stops.get(origin,''),
            'segment_destination_stop_id': dest,
            'segment_destination_name': stops.get(dest,''),
            'gapeka_departure_time': g['departure_time'],
            'gapeka_arrival_time': g['arrival_time'],
            'effective_date': args.date,
            'match_status': status,
            **fields,
        }
        output.append(row); status_counts[status] += 1
        route_status_counts[g['route_name']][status] += 1

    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    with open(args.output,'w',newline='',encoding='utf-8') as f:
        w=csv.DictWriter(f,fieldnames=list(output[0])); w.writeheader(); w.writerows(output)
    summary = {
        'source_gapeka_rows': len(gapeka), 'gtfs_trips': len(trips), 'gtfs_stop_time_rows': len(stop_times),
        'effective_date': args.date, 'matching_method': 'ordered GAPEKA route_code segment within GTFS trip stop_times; ranked by absolute departure+arrival minute difference',
        'status_counts': dict(status_counts),
        'candidate_rows_with_GTFS_service_active_on_effective_date': active_candidate_count,
        'route_status_counts': {route: dict(counts) for route, counts in route_status_counts.items()},
        'important_limitations': [
            'A segment/time candidate is not proof of identical train identity or official schedule equivalence.',
            'GTFS weekday calendar and date exceptions are evaluated for the requested effective date.',
            'Only the ordered endpoint segment and its endpoint times are compared; full route/stop-sequence validation remains a separate check.',
            'GTFS redistribution rights and feed freshness remain unverified.'
        ]
    }
    Path(args.summary).write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(json.dumps(summary,indent=2))

if __name__ == '__main__': main()
