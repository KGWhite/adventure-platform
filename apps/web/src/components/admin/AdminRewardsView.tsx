import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { BossInfo, TrainingSettings } from '../../types/battle.js';
import type { ChestSettings } from '../../types/chest.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { MAX_PAYOUT, isWholeNumber } from './payout.js';

interface SettingsField<T> {
  key: keyof T & string;
  label: string;
  min: number;
  max: number;
}

// Same limits as the API
const BOSS_FIELDS: SettingsField<BossInfo>[] = [
  { key: 'maxHp', label: 'HP', min: 1, max: 10_000 },
  { key: 'attackPower', label: '攻擊力', min: 0, max: 1_000 },
  { key: 'rewardGold', label: '金幣', min: 0, max: MAX_PAYOUT },
  { key: 'rewardMerit', label: '功績', min: 0, max: MAX_PAYOUT },
];

const TRAINING_FIELDS: SettingsField<TrainingSettings>[] = [
  { key: 'turnLimit', label: '每次回合數', min: 1, max: 20 },
  { key: 'rewardGold', label: '金幣', min: 0, max: MAX_PAYOUT },
  { key: 'rewardMerit', label: '功績', min: 0, max: MAX_PAYOUT },
  { key: 'paidRunsPerDay', label: '每人每天有獎勵的次數', min: 0, max: 100 },
];

const CHEST_FIELDS: SettingsField<ChestSettings>[] = [
  { key: 'dropPercent', label: 'Boss 掉落機率（%）', min: 0, max: 100 },
  { key: 'maxDryWins', label: '連續幾次沒掉就保底', min: 0, max: 99 },
  { key: 'skillPercent', label: '開出秘技（%）', min: 0, max: 100 },
  { key: 'itemPercent', label: '開出裝備（%）', min: 0, max: 100 },
  { key: 'gold', label: '開出的金幣數量', min: 1, max: MAX_PAYOUT },
];

interface SettingsFormProps<T> {
  title: string;
  note?: string;
  savedText: string;
  fields: SettingsField<T>[];
  settings: T;
  url: string;
  method?: 'PUT' | 'PATCH';
  token: string | null;
  validate?: (settings: T) => string | null;
}

function SettingsForm<T extends object>({
  title,
  note,
  savedText,
  fields,
  settings,
  url,
  method = 'PUT',
  token,
  validate,
}: SettingsFormProps<T>) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(fields.map(({ key }) => [key, String(settings[key])])),
  );
  const [result, setResult] = useState<{ severity: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const wrong = fields.find(({ key, min, max }) => !isWholeNumber(values[key], min, max));
    const next = Object.fromEntries(fields.map(({ key }) => [key, Number(values[key])])) as T;
    const problem = wrong
      ? `${wrong.label}需為 ${wrong.min} 到 ${wrong.max} 的整數`
      : validate?.(next);
    if (problem) {
      setResult({ severity: 'error', text: problem });
      return;
    }
    setIsSaving(true);
    setResult(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error(`儲存失敗 (HTTP ${res.status})`);
      setResult({ severity: 'success', text: savedText });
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
        {title}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        {fields.map(({ key, label }) => (
          <TextField
            key={key}
            label={label}
            value={values[key]}
            onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
            slotProps={{ htmlInput: { inputMode: 'numeric' } }}
          />
        ))}
        <Button type="submit" variant="contained" disabled={isSaving} sx={{ flexShrink: 0 }}>
          {isSaving ? '儲存中...' : '儲存'}
        </Button>
      </Stack>
      {note && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          {note}
        </Typography>
      )}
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
  const [training, setTraining] = useState<TrainingSettings | null>(null);
  const [chests, setChests] = useState<ChestSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [bossRes, trainingRes, chestRes] = await Promise.all([
        fetch(`${apiUrl}/api/v1/bosses`),
        fetch(`${apiUrl}/api/v1/training/settings`),
        fetch(`${apiUrl}/api/v1/admin/chest-settings`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (!bossRes.ok) throw new Error(`無法載入 Boss (HTTP ${bossRes.status})`);
      if (!trainingRes.ok) throw new Error(`無法載入練功設定 (HTTP ${trainingRes.status})`);
      if (!chestRes.ok) throw new Error(`無法載入寶箱設定 (HTTP ${chestRes.status})`);
      setChests(await chestRes.json());
      setTraining(await trainingRes.json());
      setBosses(await bossRes.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入獎勵設定時發生錯誤');
    }
  }, [apiUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="獎勵設定 (Rewards)"
        subtitle="設定每個敵人的強度和獎勵、練功的獎勵，以及寶箱的機率。委託的報酬請在任務管理設定。"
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
      ) : (
        <Stack spacing={2.5}>
          {bosses.length === 0 && (
            <EmptyState title="尚無 Boss" description="目前沒有可以設定的 Boss。" />
          )}
          {bosses.map((boss) => (
            <SettingsForm
              key={boss.id}
              title={boss.mazeOnly ? `${boss.name}（迷宮）` : boss.name}
              note="每次反擊的傷害是攻擊力的 0.8 到 1.33 倍，再扣掉冒險者的防禦。"
              savedText="已儲存，從下一場戰鬥開始生效。"
              fields={BOSS_FIELDS}
              settings={boss}
              url={`${apiUrl}/api/v1/bosses/${boss.id}`}
              method="PATCH"
              token={token}
            />
          ))}
          {training && (
            <SettingsForm
              title="練功"
              savedText="已儲存，從下一次練功開始生效。"
              fields={TRAINING_FIELDS}
              settings={training}
              url={`${apiUrl}/api/v1/training/settings`}
              token={token}
            />
          )}
          {chests && (
            <SettingsForm
              title="寶箱"
              note="第一次打贏 Boss 一定掉寶箱；掉落機率設為 0 就完全不掉。秘技和裝備以外的機率都是金幣，已經收集齊時也改給金幣。哪些裝備會開出，請在商店商品設定。"
              savedText="已儲存，立即生效。"
              fields={CHEST_FIELDS}
              settings={chests}
              url={`${apiUrl}/api/v1/admin/chest-settings`}
              token={token}
              validate={({ skillPercent, itemPercent }) =>
                skillPercent + itemPercent > 100 ? '秘技和裝備的機率加起來不能超過 100' : null
              }
            />
          )}
        </Stack>
      )}
    </Box>
  );
}
