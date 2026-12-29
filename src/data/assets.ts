import type { BoardsAsset, CorridorsAsset, ScheduleAsset, StationsAsset } from './types.js';

export interface LoadedTrakartaData {
  corridors: CorridorsAsset;
  stations: StationsAsset;
  boards: BoardsAsset;
  schedule: ScheduleAsset;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function loadAllData(basePath = './data'): Promise<LoadedTrakartaData> {
  const [corridors, stations, boards, schedule] = await Promise.all([
    fetchJson<CorridorsAsset>(`${basePath}/corridors.json`),
    fetchJson<StationsAsset>(`${basePath}/stations.json`),
    fetchJson<BoardsAsset>(`${basePath}/boards.json`),
    fetchJson<ScheduleAsset>(`${basePath}/schedule.json`),
  ]);
  return { corridors, stations, boards, schedule };
}
