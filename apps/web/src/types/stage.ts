// World node stations the /staff console can operate. Keep in sync with
// apps/api/src/stage/stations.ts.
export const STATIONS = [
  { nodeId: 'guild-01', icon: '🏛️', label: '公會' },
  { nodeId: 'shop-01', icon: '🏪', label: '商店' },
  { nodeId: 'training-01', icon: '🎯', label: '練功' },
  { nodeId: 'boss-01', icon: '⚔️', label: 'Boss' },
  { nodeId: 'status-01', icon: '🛡️', label: '狀態' },
  { nodeId: 'leaderboard-01', icon: '🏆', label: '排行榜' },
  { nodeId: 'prize-01', icon: '🎁', label: '兌換所' },
  { nodeId: 'maze-01', icon: '🗺️', label: '迷宮' },
] as const;

export type StationNodeId = (typeof STATIONS)[number]['nodeId'];

export interface StageState {
  nodeId: StationNodeId | null;
  updatedAt: string;
}

export interface StageChangedData {
  nodeId: StationNodeId | null;
  previousNodeId: StationNodeId | null;
}

export interface StationClearedData {
  nodeId: string;
}
