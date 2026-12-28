import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { BossInfo } from '../../types/battle.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { MAX_PAYOUT, isWholeNumber } from './payout.js';

interface BossRewardFormProps {
  boss: BossInfo;
  apiUrl: string;
  token: string | null;
}

function BossRewardForm({ boss, apiUrl, token }: BossRewardFormProps) {
  const [gold, setGold] = useState(String(boss.rewardGold));
  const [merit, setMerit] = useState(String(boss.rewardMerit));
  const [result, setResult] = useState<{ severity: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isWholeNumber(gold, 0, MAX_PAYOUT) || !isWholeNumber(merit, 0, MAX_PAYOUT)) {
      setResult({ severity: 'error', text: `金幣與功績需為 0 到 ${MAX_PAYOUT} 的整數` });
      return;
    }
    setIsSaving(true);
    setResult(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/bosses/${boss.id}/reward`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ rewardGold: Number(gold), rewardMerit: Number(merit) }),
      });
      if (!res.ok) throw new Error(`儲存失敗 (HTTP ${res.status})`);
      setResult({ severity: 'success', text: '已儲存，從下一場戰鬥開始生效。' });
    } catch (err) {
      setResult({ severity: 'error', text: err instanceof Error ? err.message : '儲存失敗' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Paper
      component="form"
      variant="outlined"
      noValidate
      onSubmit={handleSubmit}
      sx={{ p: 3, borderRadius: 3, borderColor: 'divider' }}
    >
      <Typography variant="h6" component="h2" sx={{ fontWeight: 800, mb: 2 }}>
        擊敗 {boss.name}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField
          label="金幣"
          value={gold}
          onChange={(e) => setGold(e.target.value)}
          slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        />
        <TextField
          label="功績"
          value={merit}
          onChange={(e) => setMerit(e.target.value)}
          slotProps={{ htmlInput: { inputMode: 'numeric' } }}
        />
        <Button type="submit" variant="contained" disabled={isSaving}>
          {isSaving ? '儲存中...' : '儲存'}
        </Button>
      </Stack>
      {result && (
        <Alert severity={result.severity} sx={{ mt: 2 }}>
          {result.text}
        </Alert>
      )}
    </Paper>
  );
}

export interface AdminRewardsViewProps {
  apiUrl: string;
  token: string | null;
  onOpenQuests: () => void;
}

export function AdminRewardsView({ apiUrl, token, onOpenQuests }: AdminRewardsViewProps) {
  const [bosses, setBosses] = useState<BossInfo[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/bosses`);
      if (!res.ok) throw new Error(`無法載入 Boss (HTTP ${res.status})`);
      setBosses(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入獎勵設定時發生錯誤');
    }
  }, [apiUrl]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="獎勵設定 (Rewards)"
        subtitle="設定每次擊敗 Boss 發放的金幣與功績。委託的報酬請在任務管理設定。"
        action={
          <Button variant="outlined" onClick={onOpenQuests} sx={{ borderRadius: 2 }}>
            前往任務管理
          </Button>
        }
      />
      {loadError ? (
        <ErrorState title="獎勵設定載入失敗" message={loadError} onRetry={load} />
      ) : bosses === null ? (
        <LoadingState message="載入獎勵設定中..." />
      ) : bosses.length === 0 ? (
        <EmptyState title="尚無 Boss" description="目前沒有可以設定獎勵的 Boss。" />
      ) : (
        <Stack spacing={2.5}>
          {bosses.map((boss) => (
            <BossRewardForm key={boss.id} boss={boss} apiUrl={apiUrl} token={token} />
          ))}
        </Stack>
      )}
    </Box>
  );
}
