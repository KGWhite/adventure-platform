import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import type { Rank } from '../../types/auth.js';
import { isWholeNumber } from './payout.js';

// Same upper bounds as the API
const MAX_HP = 9999;
const MAX_TURNS = 99;

interface RankExamDialogProps {
  rank: Rank;
  apiUrl: string;
  token: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function RankExamDialog({ rank, apiUrl, token, onClose, onSaved }: RankExamDialogProps) {
  const [required, setRequired] = useState(rank.examRequired);
  const [hp, setHp] = useState(String(rank.examHp));
  const [turns, setTurns] = useState(String(rank.examTurnLimit));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isWholeNumber(hp, 1, MAX_HP) || !isWholeNumber(turns, 1, MAX_TURNS)) {
      setError(`HP 需為 1 到 ${MAX_HP} 的整數，回合上限需為 1 到 ${MAX_TURNS} 的整數`);
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/ranks/${rank.id}/exam`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          examRequired: required,
          examHp: Number(hp),
          examTurnLimit: Number(turns),
        }),
      });
      if (!res.ok) throw new Error(`儲存失敗 (HTTP ${res.status})`);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : '儲存失敗');
      setIsSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle>晉升 {rank.name} 的考核</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            <FormControlLabel
              control={<Switch checked={required} onChange={(e) => setRequired(e.target.checked)} />}
              label="晉升前需要通過考核"
            />
            <TextField
              label="考核官 HP"
              value={hp}
              onChange={(e) => setHp(e.target.value)}
              disabled={!required}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
            <TextField
              label="回合上限"
              value={turns}
              onChange={(e) => setTurns(e.target.value)}
              disabled={!required}
              helperText="從下一場考核開始生效，已經通過的人不受影響"
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>取消</Button>
          <Button type="submit" variant="contained" disabled={isSaving}>
            {isSaving ? '儲存中...' : '儲存'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
