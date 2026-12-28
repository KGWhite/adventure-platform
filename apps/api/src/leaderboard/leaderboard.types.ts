// Shown on public screens, so it holds no user IDs, usernames or card values
export interface LeaderboardEntry {
  /** Adventurers with equal merit share a place (1, 2, 2, 4). */
  place: number;
  name: string;
  rank: { code: string; name: string };
  level: number;
  merit: number;
}

export interface Leaderboard {
  entries: LeaderboardEntry[];
}
