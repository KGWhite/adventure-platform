import { useCallback, useEffect, useRef, useState } from 'react';
import type { Leaderboard, LeaderboardEntry } from '../types/leaderboard.js';
import { useGameEvents } from './useGameEvents.js';

// Live leaderboard: loads on mount and reconnect, and again whenever the
// server reports a change. entries is null until the first load succeeds.
export function useLeaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const lastRequest = useRef(0);

  const refresh = useCallback(() => {
    const request = ++lastRequest.current;
    fetch('/api/v1/leaderboard')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Leaderboard | null) => {
        // A slow, older response must not replace a newer one
        if (data && request === lastRequest.current) setEntries(data.entries);
      })
      .catch(() => {});
  }, []);

  const { connected } = useGameEvents('leaderboard-01', (event) => {
    if (event.type === 'leaderboard.changed') refresh();
  });

  useEffect(() => {
    refresh();
  }, [connected, refresh]);

  return { entries, connected };
}
