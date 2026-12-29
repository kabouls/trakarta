import type { BoardsAsset, CorridorsAsset, RouteId } from '../data/types.js';

const WORLD_PX_AT_Z1735 = 512 * Math.pow(2, 17.35);
const ENDPOINT_CONNECT_MERC = 3.5 / WORLD_PX_AT_Z1735;
const MAX_SNAP_DIST_MERC = 54.0 / WORLD_PX_AT_Z1735;
const MAX_LANE_SNAP_DIST_MERC = 230.0 / WORLD_PX_AT_Z1735;
const LANE_HINT_OFFSET_MERC = 9.0 / WORLD_PX_AT_Z1735;

interface EdgeNeighbor {
  edgeId: number;
  enterAtEnd: boolean; // true = enter neighbor at its end (walk backward), false = enter at start (walk forward)
  outDx: number;
  outDy: number;
}

interface TrackEdge {
  id: number;
  routeId: RouteId;
  kind: 'run' | 'conn' | 'lane';
  candidate: boolean;
  boardCode: string | null;
  laneId: string | null;
  pairDir: 'A' | 'B' | null;
  merc: Float64Array;
  cumMerc: Float64Array;
  totalMerc: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  startDx: number;
  startDy: number;
  endDx: number;
  endDy: number;
  startNeighbors: EdgeNeighbor[];
  endNeighbors: EdgeNeighbor[];
}

export interface TrackAnchor {
  edgeId: number;
  arcMerc: number;
  walkDir: 1 | -1;
  mx: number;
  my: number;
  dx: number;
  dy: number;
}

export class DeepTrackGraph {
  private edges: TrackEdge[] = [];
  private edgesByRoute = new Map<RouteId, TrackEdge[]>();

  constructor(corridorsAsset: CorridorsAsset, boardsAsset: BoardsAsset) {
    this.buildEdges(corridorsAsset, boardsAsset);
    this.linkNeighbors();
  }

  private addEdge(
    routeId: RouteId,
    kind: 'run' | 'conn' | 'lane',
    flatMerc: number[],
    candidate: boolean,
    boardCode: string | null,
    laneId: string | null,
    pairDir: 'A' | 'B' | null,
  ): void {
    const ptCount = flatMerc.length >> 1;
    if (ptCount < 2) return;

    const merc = new Float64Array(ptCount * 2);
    const cumMerc = new Float64Array(ptCount);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let total = 0;

    for (let i = 0; i < ptCount; i++) {
      const x = flatMerc[i * 2];
      const y = flatMerc[i * 2 + 1];
      merc[i * 2] = x;
      merc[i * 2 + 1] = y;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (i > 0) {
        total += Math.hypot(x - merc[(i - 1) * 2], y - merc[(i - 1) * 2 + 1]);
      }
      cumMerc[i] = total;
    }

    if (total < 1e-11) return;

    // Outward tangent from start vertex (pointing INTO the edge)
    let startDx = 1;
    let startDy = 0;
    for (let i = 1; i < ptCount; i++) {
      const dx = merc[i * 2] - merc[0];
      const dy = merc[i * 2 + 1] - merc[1];
      const l = Math.hypot(dx, dy);
      if (l > 1e-11) {
        startDx = dx / l;
        startDy = dy / l;
        break;
      }
    }

    // Outward tangent at end vertex (pointing IN the forward direction of the edge)
    let endDx = startDx;
    let endDy = startDy;
    const last = ptCount - 1;
    for (let i = last - 1; i >= 0; i--) {
      const dx = merc[last * 2] - merc[i * 2];
      const dy = merc[last * 2 + 1] - merc[i * 2 + 1];
      const l = Math.hypot(dx, dy);
      if (l > 1e-11) {
        endDx = dx / l;
        endDy = dy / l;
        break;
      }
    }

    const edge: TrackEdge = {
      id: this.edges.length,
      routeId,
      kind,
      candidate,
      boardCode,
      laneId,
      pairDir,
      merc,
      cumMerc,
      totalMerc: total,
      minX,
      minY,
      maxX,
      maxY,
      startDx,
      startDy,
      endDx,
      endDy,
      startNeighbors: [],
      endNeighbors: [],
    };
    this.edges.push(edge);
    if (!this.edgesByRoute.has(routeId)) {
      this.edgesByRoute.set(routeId, []);
    }
    this.edgesByRoute.get(routeId)!.push(edge);
  }

  private buildEdges(corridorsAsset: CorridorsAsset, boardsAsset: BoardsAsset): void {
    for (const c of corridorsAsset.corridors) {
      for (const lr of c.deepLaneRuns || []) {
        this.addEdge(c.routeId, 'run', lr.merc, Boolean(lr.candidate || c.singleTrack), null, null, null);
      }
    }
    for (const b of boardsAsset.boards) {
      for (const conn of b.connectors || []) {
        this.addEdge(conn.routeId, 'conn', conn.merc, Boolean(conn.candidate), b.code, null, null);
      }
      for (const lane of b.lanes || []) {
        for (const seg of lane.segments) {
          this.addEdge(lane.routeId, 'lane', seg.merc, Boolean(lane.candidate), b.code, lane.id, lane.pairDir);
        }
      }
    }
  }

  private linkNeighbors(): void {
    const epsSq = ENDPOINT_CONNECT_MERC * ENDPOINT_CONNECT_MERC;
    for (const [, routeEdges] of this.edgesByRoute) {
      const n = routeEdges.length;
      for (let i = 0; i < n; i++) {
        const a = routeEdges[i];
        const aStartX = a.merc[0];
        const aStartY = a.merc[1];
        const aLast = (a.merc.length >> 1) - 1;
        const aEndX = a.merc[aLast * 2];
        const aEndY = a.merc[aLast * 2 + 1];

        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          const b = routeEdges[j];
          const bStartX = b.merc[0];
          const bStartY = b.merc[1];
          const bLast = (b.merc.length >> 1) - 1;
          const bEndX = b.merc[bLast * 2];
          const bEndY = b.merc[bLast * 2 + 1];

          // a.start <-> b.start
          let dx = aStartX - bStartX;
          let dy = aStartY - bStartY;
          if (dx * dx + dy * dy <= epsSq) {
            a.startNeighbors.push({ edgeId: b.id, enterAtEnd: false, outDx: b.startDx, outDy: b.startDy });
          }
          // a.start <-> b.end
          dx = aStartX - bEndX;
          dy = aStartY - bEndY;
          if (dx * dx + dy * dy <= epsSq) {
            a.startNeighbors.push({ edgeId: b.id, enterAtEnd: true, outDx: -b.endDx, outDy: -b.endDy });
          }
          // a.end <-> b.start
          dx = aEndX - bStartX;
          dy = aEndY - bStartY;
          if (dx * dx + dy * dy <= epsSq) {
            a.endNeighbors.push({ edgeId: b.id, enterAtEnd: false, outDx: b.startDx, outDy: b.startDy });
          }
          // a.end <-> b.end
          dx = aEndX - bEndX;
          dy = aEndY - bEndY;
          if (dx * dx + dy * dy <= epsSq) {
            a.endNeighbors.push({ edgeId: b.id, enterAtEnd: true, outDx: -b.endDx, outDy: -b.endDy });
          }
        }
      }
    }
  }

  /**
   * Project a train's center pose onto the exact nearest rendered deep-zoom polyline
   * for its route & travel direction.
   */
  public snapCenter(
    rawMx: number,
    rawMy: number,
    travelDx: number,
    travelDy: number,
    routeId: RouteId,
    laneSign: number,
  ): TrackAnchor | null {
    const routeEdges = this.edgesByRoute.get(routeId);
    if (!routeEdges || routeEdges.length === 0) return null;

    // Right-hand running hint point (matches Jakarta KRL A/B directional tracks)
    const hintX = rawMx + -travelDy * laneSign * LANE_HINT_OFFSET_MERC;
    const hintY = rawMy + travelDx * laneSign * LANE_HINT_OFFSET_MERC;
    const wantDir: 'A' | 'B' = laneSign >= 0 ? 'A' : 'B';

    let bestScore = MAX_LANE_SNAP_DIST_MERC;
    let bestEdge: TrackEdge | null = null;
    let bestArc = 0;
    let bestPx = 0;
    let bestPy = 0;
    let bestDx = travelDx;
    let bestDy = travelDy;
    let bestWalkDir: 1 | -1 = 1;

    for (let ei = 0; ei < routeEdges.length; ei++) {
      const e = routeEdges[ei];
      const edgeMaxDist = e.kind === 'lane' ? MAX_LANE_SNAP_DIST_MERC : MAX_SNAP_DIST_MERC;
      if (
        hintX < e.minX - edgeMaxDist ||
        hintX > e.maxX + edgeMaxDist ||
        hintY < e.minY - edgeMaxDist ||
        hintY > e.maxY + edgeMaxDist
      ) {
        continue;
      }

      const merc = e.merc;
      const ptCount = merc.length >> 1;
      for (let i = 0; i < ptCount - 1; i++) {
        const ax = merc[i * 2];
        const ay = merc[i * 2 + 1];
        const bx = merc[(i + 1) * 2];
        const by = merc[(i + 1) * 2 + 1];
        const sdx = bx - ax;
        const sdy = by - ay;
        const lenSq = sdx * sdx + sdy * sdy;
        if (lenSq < 1e-22) continue;

        let t = ((hintX - ax) * sdx + (hintY - ay) * sdy) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;

        const px = ax + sdx * t;
        const py = ay + sdy * t;
        const dist = Math.hypot(hintX - px, hintY - py);
        if (dist > edgeMaxDist) continue;

        const segLen = Math.sqrt(lenSq);
        const ux = sdx / segLen;
        const uy = sdy / segLen;
        const dot = ux * travelDx + uy * travelDy;
        // Reject crossing/perpendicular segments
        if (Math.abs(dot) < 0.25) continue;

        let score = dist;
        if (e.candidate) score += 3.0 / WORLD_PX_AT_Z1735;
        if (e.pairDir && e.pairDir !== wantDir) score += 4.0 / WORLD_PX_AT_Z1735;

        if (score < bestScore) {
          bestScore = score;
          bestEdge = e;
          bestArc = e.cumMerc[i] + t * segLen;
          bestPx = px;
          bestPy = py;
          bestWalkDir = dot >= 0 ? 1 : -1;
          bestDx = ux * bestWalkDir;
          bestDy = uy * bestWalkDir;
        }
      }
    }

    if (!bestEdge) return null;
    return {
      edgeId: bestEdge.id,
      arcMerc: bestArc,
      walkDir: bestWalkDir,
      mx: bestPx,
      my: bestPy,
      dx: bestDx,
      dy: bestDy,
    };
  }

  private evalOnEdge(
    edge: TrackEdge,
    arcMerc: number,
    walkDir: 1 | -1,
  ): { mx: number; my: number; dx: number; dy: number } {
    const cum = edge.cumMerc;
    const n = cum.length;
    const clamped = Math.max(0, Math.min(edge.totalMerc, arcMerc));

    let lo = 0;
    let hi = n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid] <= clamped) lo = mid;
      else hi = mid - 1;
    }

    const segLen = Math.max(1e-12, cum[lo + 1] - cum[lo]);
    const t = Math.max(0, Math.min(1, (clamped - cum[lo]) / segLen));
    const ax = edge.merc[lo * 2];
    const ay = edge.merc[lo * 2 + 1];
    const bx = edge.merc[(lo + 1) * 2];
    const by = edge.merc[(lo + 1) * 2 + 1];
    const ux = (bx - ax) / segLen;
    const uy = (by - ay) / segLen;

    return {
      mx: ax + (bx - ax) * t,
      my: ay + (by - ay) * t,
      dx: ux * walkDir,
      dy: uy * walkDir,
    };
  }

  private pickNextNeighbor(
    neighbors: EdgeNeighbor[],
    curDx: number,
    curDy: number,
    tripKey: number,
    wantDir: 'A' | 'B',
  ): EdgeNeighbor | null {
    if (neighbors.length === 0) return null;

    let bestDot = 0.25;
    const tied: EdgeNeighbor[] = [];

    for (let i = 0; i < neighbors.length; i++) {
      const nb = neighbors[i];
      const dot = nb.outDx * curDx + nb.outDy * curDy;
      if (dot < 0.25) continue;
      const nbEdge = this.edges[nb.edgeId];
      // Small preference for non-candidate & matching pairDir lanes at switches
      let score = dot;
      if (nbEdge.candidate) score -= 0.08;
      if (nbEdge.pairDir && nbEdge.pairDir === wantDir) score += 0.04;

      if (score > bestDot + 0.03) {
        bestDot = score;
        tied.length = 0;
        tied.push(nb);
      } else if (score >= bestDot - 0.03) {
        tied.push(nb);
      }
    }

    if (tied.length === 0) return null;
    if (tied.length === 1) return tied[0];
    return tied[Math.abs(Math.round(tripKey)) % tied.length];
  }

  /**
   * Advance along the track graph by `deltaMerc` (>= 0) in `dir` (+1 forward, -1 backward).
   * Returns remaining unwalked distance if a terminal dead-end (e.g. JAKK bumper) is hit.
   */
  private advanceAlongGraph(
    startEdgeId: number,
    startArc: number,
    startWalkDir: 1 | -1,
    deltaMerc: number,
    tripKey: number,
    wantDir: 'A' | 'B',
  ): { edgeId: number; arcMerc: number; walkDir: 1 | -1; remaining: number } {
    let edge = this.edges[startEdgeId];
    let arc = startArc;
    let dir: 1 | -1 = startWalkDir;
    let rem = deltaMerc;
    let hops = 0;

    while (rem > 1e-11 && hops < 10) {
      const avail = dir > 0 ? edge.totalMerc - arc : arc;
      if (rem <= avail + 1e-12) {
        arc = Math.max(0, Math.min(edge.totalMerc, arc + dir * rem));
        rem = 0;
        break;
      }
      rem -= avail;
      const curDx = dir > 0 ? edge.endDx : -edge.startDx;
      const curDy = dir > 0 ? edge.endDy : -edge.startDy;
      const neighbors = dir > 0 ? edge.endNeighbors : edge.startNeighbors;
      const next = this.pickNextNeighbor(neighbors, curDx, curDy, tripKey, wantDir);
      if (!next) {
        arc = dir > 0 ? edge.totalMerc : 0;
        break;
      }
      edge = this.edges[next.edgeId];
      arc = next.enterAtEnd ? edge.totalMerc : 0;
      dir = next.enterAtEnd ? -1 : 1;
      hops++;
    }

    return { edgeId: edge.id, arcMerc: arc, walkDir: dir, remaining: rem };
  }

  /**
   * Sample `sampleCount` exact arc-length-spaced points along the rendered deep-zoom track
   * centered on `anchor` with total Mercator span `totalSpanMerc`.
   * Automatically shifts away from terminal bumpers (e.g. JAKK) so trains never bunch up.
   */
  public sampleRibbon(
    anchor: TrackAnchor,
    totalSpanMerc: number,
    sampleCount: number,
    tripKey: number,
    laneSign: number,
    outX: Float64Array,
    outY: Float64Array,
    rtcMx: number,
    rtcMy: number,
  ): boolean {
    const wantDir: 'A' | 'B' = laneSign >= 0 ? 'A' : 'B';
    const halfSpan = totalSpanMerc * 0.5;

    // Walk backward to rear end of train
    const backWalk = this.advanceAlongGraph(
      anchor.edgeId,
      anchor.arcMerc,
      (anchor.walkDir * -1) as 1 | -1,
      halfSpan,
      tripKey,
      wantDir,
    );

    // Rear start state (facing forward along train travel direction!)
    let curEdgeId = backWalk.edgeId;
    let curArc = backWalk.arcMerc;
    let curWalkDir = (backWalk.walkDir * -1) as 1 | -1;

    // If forward direction hits a terminal bumper, shift rear start back so train fits cleanly
    if (backWalk.remaining < 1e-11) {
      const fwdCheck = this.advanceAlongGraph(
        anchor.edgeId,
        anchor.arcMerc,
        anchor.walkDir,
        halfSpan,
        tripKey,
        wantDir,
      );
      if (fwdCheck.remaining > 1e-11) {
        const shiftedBack = this.advanceAlongGraph(
          curEdgeId,
          curArc,
          (curWalkDir * -1) as 1 | -1,
          fwdCheck.remaining,
          tripKey,
          wantDir,
        );
        curEdgeId = shiftedBack.edgeId;
        curArc = shiftedBack.arcMerc;
        curWalkDir = (shiftedBack.walkDir * -1) as 1 | -1;
      }
    }

    const stepMerc = totalSpanMerc / (sampleCount - 1);

    for (let k = 0; k < sampleCount; k++) {
      const pt = this.evalOnEdge(this.edges[curEdgeId], curArc, curWalkDir);
      outX[k] = pt.mx - rtcMx;
      outY[k] = pt.my - rtcMy;

      if (k < sampleCount - 1) {
        const next = this.advanceAlongGraph(curEdgeId, curArc, curWalkDir, stepMerc, tripKey, wantDir);
        curEdgeId = next.edgeId;
        curArc = next.arcMerc;
        curWalkDir = next.walkDir;
        if (next.remaining > 1e-11) {
          // Extrapolate smoothly along last tangent if track ends before train finishes
          const endPt = this.evalOnEdge(this.edges[curEdgeId], curArc, curWalkDir);
          for (let r = k + 1; r < sampleCount; r++) {
            const extra = (r - k) * stepMerc;
            outX[r] = endPt.mx + endPt.dx * extra - rtcMx;
            outY[r] = endPt.my + endPt.dy * extra - rtcMy;
          }
          break;
        }
      }
    }

    return true;
  }
}
