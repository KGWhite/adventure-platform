import { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import type { ActionCardKind } from '../../types/battle.js';
import type { PhysicalCard } from '../../types/card.js';
import { printCards } from '../../utils/printCards.js';
import { ErrorState } from '../common/index.js';
import { CardDialog } from './CardDialog.js';

interface ActionCard {
  value: string;
  type: ActionCardKind;
  label: string | null;
}

const toPhysicalCard = (card: ActionCard): PhysicalCard => ({
  kind: 'action',
  value: card.value,
  title: card.label ?? card.type,
});

/** Shared action cards used in boss battles, to print or write to NFC tags. */
export function ActionCardsSection({ apiUrl }: { apiUrl: string }) {
  const [cards, setCards] = useState<ActionCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openCard, setOpenCard] = useState<PhysicalCard | null>(null);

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
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 800 }}>
          行動卡
        </Typography>
        <Button
          disabled={cards.length === 0}
          onClick={() => printCards(cards.map(toPhysicalCard))}
        >
          列印全部行動卡
        </Button>
      </Box>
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
              <Button
                size="small"
                aria-label={`製作 ${card.label ?? card.type}`}
                onClick={() => setOpenCard(toPhysicalCard(card))}
              >
                製卡
              </Button>
            </Paper>
          ))}
        </Box>
      )}
      {openCard && <CardDialog card={openCard} onClose={() => setOpenCard(null)} />}
    </Box>
  );
}
