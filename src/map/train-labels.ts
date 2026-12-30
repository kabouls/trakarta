import type maplibregl from 'maplibre-gl';
import { TRAIN_POSE_STRIDE, type SimulationFrame, type StationBoard } from '../data/types.js';

const WORLD_PX_AT_Z1735 = 512 * Math.pow(2, 17.35);

function mercToLon(mx: number): number {
  return mx * 360 - 180;
}

function mercToLat(my: number): number {
  const n = Math.PI - 2 * Math.PI * my;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/**
 * Lightweight canvas overlay for:
 * 1. Non-overlapping deep-zoom schematic board headers (anchored outside the tracks using OG `labelPlacement`).
 * 2. Deep-zoom train number pills snapped strictly to each train's midpoint, avoiding sidebar, callout, and board headers.
 */
export class TrainLabelsOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private map: maplibregl.Map;
  private boards: StationBoard[];
  private latestFrame: SimulationFrame | null = null;
  private selectedLaneId: string | null = null;
  private selectedStationId: string | null = null;
  private hasSelectionFocus = false;
  private journeyDimMode = false;
  private focusedTripId: string | null = null;
  private journeyTripIds: Set<string> | null = null;
  private dpr = 1;
  private wasDrawn = false;
  private textWidthCache = new Map<string, number>();
  private cachedCalloutBox: { x0: number; y0: number; x1: number; y1: number } | null = null;
  /** Clickable outside-track station badge hit rects in deep zoom */
  private boardBadgeHits: Array<{ code: string; x0: number; y0: number; x1: number; y1: number }> = [];
  /** Clickable train name pill hit rects in deep zoom */
  private trainBadgeHits: Array<{ tripId: string; x0: number; y0: number; x1: number; y1: number }> = [];
  private getTrainHeadMerc: ((tripId: string) => { mx: number; my: number } | null) | null;

  constructor(
    map: maplibregl.Map,
    boards: StationBoard[] = [],
    getTrainHeadMerc?: (tripId: string) => { mx: number; my: number } | null
  ) {
    this.map = map;
    this.boards = boards;
    this.getTrainHeadMerc = getTrainHeadMerc ?? null;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'train-labels-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    map.getContainer().appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable for TrainLabelsOverlay');
    this.ctx = ctx;

    this.resize();
    map.on('resize', () => this.resize());
    map.on('render', () => this.draw());
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        this.textWidthCache.clear();
        this.draw();
      });
    }
  }

  public updateFrame(frame: SimulationFrame): void {
    this.latestFrame = frame;
    this.draw();
  }

  public setFocusState(
    selectedLaneId: string | null,
    hasTrainFocus: boolean,
    selectedStationId: string | null = null,
  ): void {
    this.selectedLaneId = selectedLaneId;
    this.selectedStationId = selectedStationId;
    this.hasSelectionFocus = Boolean(selectedLaneId || hasTrainFocus);
    this.refreshCalloutBox();
    this.draw();
  }

  public setJourneyFocus(
    dimMode: boolean,
    tripIds: string[] | null,
    focusedTripId: string | null = null,
  ): void {
    this.journeyDimMode = dimMode;
    this.focusedTripId = focusedTripId;
    this.journeyTripIds = tripIds && tripIds.length > 0 ? new Set(tripIds) : null;
    this.draw();
  }

  public refreshCalloutBox(): void {
    const calloutEl = document.getElementById('callout');
    if (calloutEl && !calloutEl.classList.contains('hidden')) {
      const r = calloutEl.getBoundingClientRect();
      this.cachedCalloutBox = { x0: r.left - 6, y0: r.top - 6, x1: r.right + 6, y1: r.bottom + 6 };
    } else {
      this.cachedCalloutBox = null;
    }
  }

  /** Hit-test a click/tap on a deep-zoom outside-track station circle + label badge */
  public hitTestBoardBadge(x: number, y: number): string | null {
    for (let i = 0; i < this.boardBadgeHits.length; i++) {
      const b = this.boardBadgeHits[i];
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) {
        return b.code;
      }
    }
    return null;
  }

  /** Hit-test a click/tap on a deep-zoom train name pill */
  public hitTestTrainBadge(x: number, y: number): string | null {
    const pad = 4;
    for (let i = 0; i < this.trainBadgeHits.length; i++) {
      const b = this.trainBadgeHits[i];
      if (x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad) {
        return b.tripId;
      }
    }
    return null;
  }

  private resize(): void {
    const rect = this.map.getContainer().getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.max(1, Math.round(rect.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * this.dpr));
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;
    this.refreshCalloutBox();
  }

  private measureCached(font: string, text: string): number {
    const key = `${font}|${text}`;
    let w = this.textWidthCache.get(key);
    if (w === undefined) {
      w = this.ctx.measureText(text).width;
      this.textWidthCache.set(key, w);
    }
    return w;
  }

  public draw(): void {
    const zoom = this.map.getZoom();
    const ctx = this.ctx;
    const w = this.canvas.width / this.dpr;
    const h = this.canvas.height / this.dpr;
    if (zoom < 15.2) {
      this.boardBadgeHits.length = 0;
      this.trainBadgeHits.length = 0;
      if (this.wasDrawn) {
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        this.wasDrawn = false;
      }
      return;
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.wasDrawn = true;
    this.boardBadgeHits.length = 0;
    this.trainBadgeHits.length = 0;

    const deep = zoom >= 15.6;
    const sidebarSafeX = w > 768 ? 358 : 12;
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];

    // Use cached callout rect (zero synchronous DOM layout reflows during 60fps zoom!)
    if (this.cachedCalloutBox) {
      placed.push(this.cachedCalloutBox);
    }

    // 1. Non-overlapping deep-zoom schematic board headers + selectable solid track color circular nodes
    if (deep && this.boards.length > 0) {
      for (const board of this.boards) {
        for (const lane of board.lanes) {
          const bankSeg = lane.segments.find((s) => s.kind === 'bank') || lane.segments[0];
          if (!bankSeg || bankSeg.merc.length < 4) continue;
          const midMx = (bankSeg.merc[0] + bankSeg.merc[bankSeg.merc.length - 2]) * 0.5;
          const midMy = (bankSeg.merc[1] + bankSeg.merc[bankSeg.merc.length - 1]) * 0.5;
          const p = this.map.project([mercToLon(midMx), mercToLat(midMy)]);
          if (p.x < sidebarSafeX + 8 || p.x > w - 12 || p.y < 52 || p.y > h - 52) continue;

          const isSelectedLane = this.selectedLaneId === lane.id;
          const nodeAlpha = this.journeyDimMode
            ? (this.selectedStationId === board.code ? 1.0 : 0.20)
            : this.hasSelectionFocus && !isSelectedLane
              ? 0.35
              : 1.0;
          const r = isSelectedLane ? 5.2 : 4.2;

          ctx.save();
          ctx.globalAlpha = nodeAlpha;
          ctx.fillStyle = lane.color;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      const scaleS = Math.min(1.15, Math.max(0.42, Math.pow(2, zoom - 17.35)));
      ctx.font = "700 13.5px 'Space Grotesk', system-ui, -apple-system, sans-serif";
      ctx.textBaseline = 'middle';

      for (const board of this.boards) {
        const lp = board.labelPlacement;
        if (!lp) continue;
        const tw = this.measureCached('h', lp.text);
        const dotR = 6.2;
        const dotGap = 8;
        const totalW = dotR * 2 + dotGap + tw;
        const th = 22;

        const isTransitBoard =
          board.code === 'MRI' ||
          board.code === 'THB' ||
          board.code === 'DU' ||
          board.code === 'JAKK' ||
          board.code === 'KPB' ||
          board.code === 'JNG';
        const badgeDotR = isTransitBoard ? 7.6 : dotR;

        // Place the station circle + name cleanly outside the tracks:
        // - Vertical/diagonal boards (nodes spread horizontally): right beside the rightmost track node.
        // - Horizontal E-W boards like Jatinegara (nodes stacked vertically): directly above the topmost track node,
        //   aligned on the exact same column as the track nodes and parallel to the tracks!
        let x0: number;
        let ly: number;
        if (board.lanes.length > 0) {
          const nodePts: { x: number; y: number }[] = [];
          for (const lane of board.lanes) {
            const bankSeg = lane.segments.find((s) => s.kind === 'bank') || lane.segments[0];
            if (!bankSeg || bankSeg.merc.length < 4) continue;
            const midMx = (bankSeg.merc[0] + bankSeg.merc[bankSeg.merc.length - 2]) * 0.5;
            const midMy = (bankSeg.merc[1] + bankSeg.merc[bankSeg.merc.length - 1]) * 0.5;
            nodePts.push(this.map.project([mercToLon(midMx), mercToLat(midMy)]));
          }
          if (nodePts.length > 0) {
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            let rightPt = nodePts[0];
            let topPt = nodePts[0];
            for (const p of nodePts) {
              if (p.x < minX) minX = p.x;
              if (p.x > maxX) maxX = p.x;
              if (p.y < minY) minY = p.y;
              if (p.y > maxY) maxY = p.y;
              if (p.x > rightPt.x) rightPt = p;
              if (p.y < topPt.y) topPt = p;
            }
            const spanX = maxX - minX;
            const spanY = maxY - minY;
            if (spanY > spanX * 1.15) {
              // Horizontal tracks (e.g. Jatinegara): place (T) directly above the topmost track node
              x0 = topPt.x - badgeDotR;
              ly = topPt.y - 24;
            } else {
              x0 = rightPt.x + 20;
              ly = rightPt.y;
            }
          } else {
            const origin = this.map.project([board.lon, board.lat]);
            x0 = origin.x + lp.dx * scaleS + (lp.mode === 'right' ? lp.padPx : -totalW / 2);
            ly = origin.y + lp.dy * scaleS + (lp.mode === 'above' ? -lp.padPx : 0);
          }
        } else {
          const origin = this.map.project([board.lon, board.lat]);
          const baseX = origin.x + lp.dx * scaleS + (lp.mode === 'right' ? lp.padPx : 0);
          x0 = lp.mode === 'right' ? baseX : baseX - totalW / 2;
          ly = origin.y + lp.dy * scaleS + (lp.mode === 'above' ? -lp.padPx : 0);
        }

        const x1 = x0 + totalW;
        if (x1 < sidebarSafeX + 8 || x0 > w - 12 || ly < 56 || ly > h - 68) continue;

        let box = { x0: x0 - 6, y0: ly - th / 2 - 2, x1: x1 + 6, y1: ly + th / 2 + 2 };
        if (placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) {
          ly = Math.max(66, Math.min(h - 90, ly + (lp.mode === 'above' ? -28 : 34)));
          box = { x0: x0 - 6, y0: ly - th / 2 - 2, x1: x1 + 6, y1: ly + th / 2 + 2 };
        }
        placed.push(box);
        this.boardBadgeHits.push({ code: board.code, ...box });

        // Selectable station circle + name outside the tracks (with bold "T" inside for canonical KRL transit hubs!)
        const isSelectedStation = this.selectedStationId === board.code;
        const cx = x0 + badgeDotR;
        const labelStartX = cx + badgeDotR + dotGap;
        ctx.save();
        if (this.journeyDimMode && !isSelectedStation) {
          ctx.globalAlpha = 0.22;
        }
        if (isSelectedStation) {
          const padX = 9;
          const padY = 5;
          const chipX = x0 - padX;
          const chipY = ly - th / 2 - padY + 2;
          const chipW = badgeDotR * 2 + dotGap + tw + padX * 2;
          const chipH = th + padY * 2 - 4;
          ctx.shadowColor = 'rgba(17, 24, 39, 0.24)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 4;
          ctx.fillStyle = '#111827';
          ctx.beginPath();
          ctx.roundRect(chipX, chipY, chipW, chipH, 999);
          ctx.fill();
          ctx.shadowColor = 'transparent';

          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#60a5fa';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.arc(cx, ly, badgeDotR - 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (isTransitBoard) {
            ctx.font = "700 9.5px 'Space Grotesk', system-ui, -apple-system, sans-serif";
            ctx.textAlign = 'center';
            ctx.fillStyle = '#111827';
            ctx.fillText('T', cx, ly + 0.5);
            ctx.font = "700 13.5px 'Space Grotesk', system-ui, -apple-system, sans-serif";
          }

          ctx.textAlign = 'left';
          ctx.fillStyle = '#ffffff';
          ctx.fillText(lp.text, labelStartX, ly);
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#111827';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(cx, ly, badgeDotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          if (isTransitBoard) {
            ctx.font = "700 9.5px 'Space Grotesk', system-ui, -apple-system, sans-serif";
            ctx.textAlign = 'center';
            ctx.fillStyle = '#111827';
            ctx.fillText('T', cx, ly + 0.5);
            ctx.font = "700 13.5px 'Space Grotesk', system-ui, -apple-system, sans-serif";
          }

          ctx.textAlign = 'left';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
          ctx.lineWidth = 4.2;
          ctx.lineJoin = 'round';
          ctx.strokeText(lp.text, labelStartX, ly);
          ctx.fillStyle = '#111827';
          ctx.fillText(lp.text, labelStartX, ly);
        }
        ctx.restore();
      }
    }

    // 2. Lane-snapped train number pills
    const frame = this.latestFrame;
    if (!frame || frame.count === 0) return;

    const pairOffsetMerc = deep ? 9.0 / WORLD_PX_AT_Z1735 : 0;
    ctx.font = "600 11px 'DM Sans', system-ui, -apple-system, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const poses = frame.poses;
    for (let i = 0; i < frame.count; i++) {
      const base = i * TRAIN_POSE_STRIDE;
      const rawMx = poses[base];
      const rawMy = poses[base + 1];
      const bearing = poses[base + 2];
      const laneSign = poses[base + 4];

      const tr = frame.trains[i];
      const rawHs = (tr.headsign || tr.toStationName || '').replace(/\s+VIA\s+.*/i, '').trim();
      const shortHs = rawHs
        .toLowerCase()
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
        .replace(/\b(Hi|Bni|Asean|Mrt)\b/g, (m) => m.toUpperCase());
      const label = shortHs ? `${tr.trainNumber} → ${shortHs}` : tr.trainNumber;
      const tw = this.measureCached('p', label) + 12;
      const th = 17;

      const geoNx = -Math.sin(bearing);
      const geoNy = Math.cos(bearing);
      const headMerc = this.getTrainHeadMerc?.(tr.tripId) ?? null;
      const anchorMx = headMerc ? headMerc.mx : rawMx + geoNx * laneSign * pairOffsetMerc;
      const anchorMy = headMerc ? headMerc.my : rawMy + geoNy * laneSign * pairOffsetMerc;

      const pt = this.map.project([mercToLon(anchorMx), mercToLat(anchorMy)]);
      // Project a tiny forward step along bearing so the label normal is exact in screen-space
      // (rotation-safe when the map is rotated in Journey Mode or manually!)
      const stepMerc = 1e-6;
      const ptFwd = this.map.project([
        mercToLon(anchorMx + Math.cos(bearing) * stepMerc),
        mercToLat(anchorMy + Math.sin(bearing) * stepMerc),
      ]);
      const tdx = ptFwd.x - pt.x;
      const tdy = ptFwd.y - pt.y;
      const tLen = Math.hypot(tdx, tdy) || 1;
      const sideSign = laneSign >= 0 ? 1 : -1;
      const nx = (-tdy / tLen) * sideSign;
      const ny = (tdx / tLen) * sideSign;

      // Exact supporting-box projection along (nx, ny): guarantees the pill's nearest corner
      // stays at least `padFromCenter` px clear of the train centerline at EVERY angle & rotation!
      const halfBoxProj = Math.abs(nx) * (tw * 0.5) + Math.abs(ny) * (th * 0.5);
      const padFromCenter = deep ? 20 : 18;
      const dist = padFromCenter + halfBoxProj;
      const lx = pt.x + nx * dist;
      const ly = pt.y + ny * dist;

      if (lx < sidebarSafeX + 20 || lx > w - 24 || ly < 60 || ly > h - 64) continue;

      const box = { x0: lx - tw / 2, y0: ly - th / 2, x1: lx + tw / 2, y1: ly + th / 2 };

      if (placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
      placed.push(box);
      this.trainBadgeHits.push({ tripId: tr.tripId, ...box });

      const isHighlightedTrain =
        (!this.journeyDimMode && !this.focusedTripId) ||
        tr.tripId === this.focusedTripId ||
        Boolean(this.journeyTripIds?.has(tr.tripId));
      const labelAlpha = isHighlightedTrain ? 1.0 : this.journeyDimMode ? 0.20 : 0.38;

      ctx.save();
      ctx.globalAlpha = labelAlpha;
      if (isHighlightedTrain) {
        ctx.shadowColor = 'rgba(17, 24, 39, 0.08)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = '#e4eaf4';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(box.x0, box.y0, tw, th, 8);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.stroke();

      ctx.fillStyle = '#111827';
      ctx.fillText(label, lx, ly + 0.5);
      ctx.restore();
    }
  }
}
