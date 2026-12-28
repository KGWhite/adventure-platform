export interface LeaderboardEntry {
  place: number;
  name: string;
  rank: { code: string; name: string };
  level: number;
  merit: number;
}

export interface Leaderboard {
  entries: LeaderboardEntry[];
}
