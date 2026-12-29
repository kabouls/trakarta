import type { CorridorsAsset, RouteFilterSpec, ScheduleAsset, StationsAsset } from '../data/types.js';
import { ScheduleEngine } from '../schedule/engine.js';

type WorkerRequest =
  | {
      type: 'init';
      corridors: CorridorsAsset;
      stations: StationsAsset;
      schedule: ScheduleAsset;
    }
  | {
      type: 'tick';
      serviceSeconds: number;
      routeFilter: RouteFilterSpec;
    };

let engine: ScheduleEngine | null = null;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    engine = new ScheduleEngine(msg.corridors, msg.stations, msg.schedule);
    self.postMessage({ type: 'ready' });
    return;
  }

  if (msg.type === 'tick' && engine) {
    const frame = engine.evaluate(msg.serviceSeconds, msg.routeFilter);
    // Transfer both Float32Array buffers with zero-copy overhead
    (self as unknown as Worker).postMessage(
      {
        type: 'frame',
        frame,
      },
      [frame.poses.buffer, frame.spinePoses.buffer],
    );
  }
};
