import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import type { Rank } from '../../types/auth.js';
import type { BossInfo } from '../../types/battle.js';
import type { Quest } from '../../types/quest.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { MAX_PAYOUT, isWholeNumber } from './payout.js';

const COLUMNS = ['委託', '目標', '報酬', '階級限制', '進行中', '開放接取', ''];

type AdminQuest = Quest & { activeCount: number; staffNote: string | null };

interface QuestForm {
  title: string;
  description: string;
  objectiveType: Quest['objectiveType'];
  targetId: string;
  targetCount: string;
  staffNote: string;
  perPersonLimit: string;
  rewardGold: string;
  rewardMerit: string;
  rewardChest: boolean;
  requiredRankCode: string;
  enabled: boolean;
}

const toForm = (quest: AdminQuest): QuestForm => ({
  title: quest.title,
  description: quest.description,
  objectiveType: quest.objectiveType,
  targetId: quest.targetId ?? '',
  targetCount: String(quest.targetCount),
  staffNote: quest.staffNote ?? '',
  perPersonLimit: quest.perPersonLimit === null ? '' : String(quest.perPersonLimit),
  rewardGold: String(quest.rewardGold),
  rewardMerit: String(quest.rewardMerit),
  rewardChest: quest.rewardChest,
  requiredRankCode: quest.requiredRank?.code ?? '',
  enabled: quest.enabled,
});

const toBody = (form: QuestForm) => ({
  ...form,
  title: form.title.trim(),
  description: form.description.trim(),
  targetCount: Number(form.targetCount),
  staffNote: form.staffNote.trim() || null,
  perPersonLimit: form.perPersonLimit.trim() ? Number(form.perPersonLimit) : null,
  rewardGold: Number(form.rewardGold),
  rewardMerit: Number(form.rewardMerit),
  requiredRankCode: form.requiredRankCode || null,
});

function validate(form: QuestForm): string | null {
  if (!form.title.trim()) return '請輸入委託名稱';
  if (!form.description.trim()) return '請輸入委託說明';
  if (form.objectiveType === 'defeat_boss') {
    if (!form.targetId) return '請選擇要擊敗的 Boss';
    if (!isWholeNumber(form.targetCount, 1, 99)) return '擊敗次數需為 1 到 99 的整數';
  }
  if (form.perPersonLimit.trim() && !isWholeNumber(form.perPersonLimit, 1, 99)) {
    return '每人完成次數需為 1 到 99 的整數，或留空表示不限';
  }
  if (!isWholeNumber(form.rewardGold, 0, MAX_PAYOUT) || !isWholeNumber(form.rewardMerit, 0, MAX_PAYOUT)) {
    return `金幣與功績需為 0 到 ${MAX_PAYOUT} 的整數`;
  }
  return null;
}

export interface AdminQuestsViewProps {
  apiUrl: string;
  token: string | null;
  ranks: Rank[];
}

export function AdminQuestsView({ apiUrl, token, ranks }: AdminQuestsViewProps) {
  const [quests, setQuests] = useState<AdminQuest[] | null>(null);
  const [bosses, setBosses] = useState<BossInfo[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // editing: the quest being edited, or null while creating one
  const [editing, setEditing] = useState<AdminQuest | null>(null);
  const [form, setForm] = useState<QuestForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [questsRes, bossesRes] = await Promise.all([
        fetch(`${apiUrl}/api/v1/admin/quests`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiUrl}/api/v1/bosses`),
      ]);
      if (!questsRes.ok) throw new Error(`無法載入委託 (HTTP ${questsRes.status})`);
      if (!bossesRes.ok) throw new Error(`無法載入 Boss (HTTP ${bossesRes.status})`);
      setQuests(await questsRes.json());
      setBosses(await bossesRes.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入委託時發生錯誤');
    }
  }, [apiUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (id: string | null, body: ReturnType<typeof toBody>) => {
    const res = await fetch(`${apiUrl}/api/v1/quests${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`儲存失敗 (HTTP ${res.status})`);
    await load();
  };

  const openForm = (quest: AdminQuest | null) => {
    setEditing(quest);
    setFormError(null);
    setForm(
      quest
        ? toForm(quest)
        : {
            title: '',
            description: '',
            objectiveType: 'staff_confirm',
            targetId: bosses[0]?.id ?? '',
            targetCount: '1',
            staffNote: '',
            perPersonLimit: '1',
            rewardGold: '100',
            rewardMerit: '10',
            rewardChest: false,
            requiredRankCode: '',
            enabled: true,
          },
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const problem = validate(form);
    setFormError(problem);
    if (problem) return;

    setIsSubmitting(true);
    try {
      await save(editing?.id ?? null, toBody(form));
      setForm(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggle = async (quest: AdminQuest, enabled: boolean) => {
    setSavingId(quest.id);
    setActionError(null);
    try {
      await save(quest.id, toBody({ ...toForm(quest), enabled }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setSavingId(null);
    }
  };

  const bossName = (id: string) => bosses.find((boss) => boss.id === id)?.name ?? id;
  const field = (key: Exclude<keyof QuestForm, 'enabled' | 'rewardChest'>, label: string) => ({
    label,
    fullWidth: true,
    value: form?.[key] ?? '',
    onChange: (e: { target: { value: string } }) =>
      setForm((current) => current && { ...current, [key]: e.target.value }),
  });
  const numberInput = { htmlInput: { inputMode: 'numeric' as const } };

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="任務管理 (Quests)"
        subtitle="新增與編輯公會委託、報酬和階級限制。關閉接取後，已接取的冒險者仍可完成並領獎。"
        action={
          <Button
            variant="contained"
            startIcon={<AddOutlinedIcon />}
            onClick={() => openForm(null)}
            disabled={quests === null}
            sx={{ borderRadius: 2 }}
          >
            新增委託
          </Button>
        }
      />

      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}

      {loadError ? (
        <ErrorState title="委託載入失敗" message={loadError} onRetry={load} />
      ) : quests === null ? (
        <LoadingState message="載入委託中..." />
      ) : quests.length === 0 ? (
        <EmptyState title="尚無委託" description="按「新增委託」建立第一個委託。" />
      ) : (
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: 3, bgcolor: 'background.paper', borderColor: 'divider', overflowX: 'auto' }}
        >
          <Table sx={{ minWidth: 820 }}>
            <TableHead sx={{ bgcolor: 'rgba(240, 233, 218, 0.6)' }}>
              <TableRow>
                {COLUMNS.map((label) => (
                  <TableCell key={label} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.95rem' }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {quests.map((quest) => (
                <TableRow key={quest.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ fontWeight: 700 }}>{quest.title}</TableCell>
                  <TableCell>
                    {quest.objectiveType === 'staff_confirm'
                      ? '工作人員現場確認'
                      : `擊敗 ${bossName(quest.targetId ?? '')} × ${quest.targetCount}`}
                    <br />
                    {quest.perPersonLimit === null ? '不限次數' : `每人 ${quest.perPersonLimit} 次`}
                  </TableCell>
                  <TableCell>
                    {quest.rewardGold} 金幣
                    <br />
                    {quest.rewardMerit} 功績
                    {quest.rewardChest && (
                      <>
                        <br />
                        寶箱 1 個
                      </>
                    )}
                  </TableCell>
                  <TableCell>{quest.requiredRank ? `${quest.requiredRank.name} 以上` : '不限'}</TableCell>
                  <TableCell>{quest.activeCount} 人</TableCell>
                  <TableCell>
                    <Switch
                      checked={quest.enabled}
                      disabled={savingId === quest.id}
                      onChange={(e) => handleToggle(quest, e.target.checked)}
                      slotProps={{ input: { 'aria-label': `開放接取「${quest.title}」` } }}
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="small" onClick={() => openForm(quest)}>
                      編輯
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={form !== null} onClose={() => setForm(null)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSubmit} noValidate>
          <DialogTitle sx={{ fontWeight: 700 }}>{editing ? '編輯委託' : '新增委託'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              {formError && <Alert severity="error">{formError}</Alert>}
              {editing !== null && editing.activeCount > 0 && (
                <Alert severity="info">
                  有 {editing.activeCount} 位冒險者正在進行這項委託。他們領獎時會依新的報酬發放，擊敗次數則維持接取時的設定。
                </Alert>
              )}
              <TextField {...field('title', '委託名稱')} required slotProps={{ htmlInput: { maxLength: 80 } }} />
              <TextField
                {...field('description', '委託說明')}
                required
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 500 } }}
              />
              <TextField {...field('objectiveType', '完成方式')} select>
                <MenuItem value="staff_confirm">工作人員現場確認</MenuItem>
                <MenuItem value="defeat_boss">擊敗 Boss（系統自動判斷）</MenuItem>
              </TextField>
              {form?.objectiveType === 'staff_confirm' ? (
                <TextField
                  {...field('staffNote', '確認方式')}
                  multiline
                  minRows={2}
                  helperText="例如正確的通關密語。只有工作人員看得到，不會出現在大螢幕。"
                  slotProps={{ htmlInput: { maxLength: 300 } }}
                />
              ) : (
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField {...field('targetId', '擊敗的 Boss')} select>
                    {bosses.map((boss) => (
                      <MenuItem key={boss.id} value={boss.id}>
                        {boss.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField {...field('targetCount', '擊敗次數')} slotProps={numberInput} />
                </Stack>
              )}
              <TextField
                {...field('perPersonLimit', '每人可完成次數')}
                helperText="留空表示不限次數。"
                slotProps={numberInput}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField {...field('rewardGold', '金幣報酬')} slotProps={numberInput} />
                <TextField {...field('rewardMerit', '功績報酬')} slotProps={numberInput} />
              </Stack>
              <FormControlLabel
                label="另外附一個寶箱"
                control={
                  <Switch
                    checked={form?.rewardChest ?? false}
                    onChange={(e) =>
                      setForm((current) => current && { ...current, rewardChest: e.target.checked })
                    }
                  />
                }
              />
              <TextField
                {...field('requiredRankCode', '階級限制')}
                select
                slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              >
                <MenuItem value="">不限</MenuItem>
                {ranks.map((rank) => (
                  <MenuItem key={rank.id} value={rank.code}>
                    {rank.name} 以上
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setForm(null)} disabled={isSubmitting}>
              取消
            </Button>
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? '儲存中...' : '儲存'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}
