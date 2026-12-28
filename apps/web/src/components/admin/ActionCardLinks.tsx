import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { ActionCardKind } from '../../types/battle.js';
import { ErrorState } from '../common/index.js';
import { CopyCardLink } from './CopyCardLink.js';

interface ActionCard {
  value: string;
  type: ActionCardKind;
  label: string | null;
}

/** Links of the shared action cards used in boss battles. */
export function ActionCardLinks({ apiUrl }: { apiUrl: string }) {
  const [cards, setCards] = useState<ActionCard[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/action-cards`);
      if (!res.ok) throw new Error(`無法載入行動卡 (HTTP ${res.status})`);
      setCards(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : '載入行動卡時發生錯誤');
    }
  }, [apiUrl]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="h6" component="h2" sx={{ fontWeight: 800, mb: 2 }}>
        行動卡
      </Typography>
      {error ? (
        <ErrorState title="行動卡載入失敗" message={error} onRetry={load} />
      ) : (
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          }}
        >
          {cards.map((card) => (
            <Paper key={card.value} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
              <Typography sx={{ fontWeight: 700 }}>{card.label ?? card.type}</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', fontFamily: 'monospace' }}>
                {card.value}
              </Typography>
              <CopyCardLink kind="action" value={card.value} />
            </Paper>
          ))}
        </Box>
      )}
    </Box>
  );
}
