import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { GoldHistory, GoldSource } from '../../types/gold.js';
import { newRequestId } from '../../utils/requestId.js';
import { ErrorState, LoadingState } from '../common/index.js';
import { isWholeNumber } from './payout.js';

// Same limit as the API
const MAX_ADJUSTMENT = 100_000;

const COLUMNS = ['時間', '原因', '增減', '餘額', '經手人'];

const SOURCE_LABELS: Record<GoldSource, string> = {
  OPENING_BALANCE: '期初餘額',
  BATTLE_VICTORY: '打贏 Boss',
  QUEST_REWARD: '任務獎勵',
  TRAINING: '練功',
  CHEST: '打開寶箱',
  MAZE_CHEST: '迷宮寶箱',
  MAZE_SURPRISE: '迷宮奇遇',
  SHOP_PURCHASE: '商店購買',
  PRIZE_REDEMPTION: '兌換獎品',
  PRIZE_CANCELLATION: '取消兌換',
  ADMIN_ADJUSTMENT: '手動調整',
};

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });

interface GoldSectionProps {
  adventurerId: string;
  apiUrl: string;
  token: string | null;
}

/** An adventurer's balance, every change to it, and a way to correct mistakes. */
export function GoldSection({ adventurerId, apiUrl, token }: GoldSectionProps) {
  const url = `${apiUrl}/api/v1/admin/adventurers/${adventurerId}/gold`;
  const [history, setHistory] = useState<GoldHistory | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAdjusting, setIsAdjusting] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Kept while retrying the same adjustment, so it is never counted twice
  const requestIdRef = useRef('');

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`無法載入金幣紀錄 (HTTP ${res.status})`);
      setHistory(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入金幣紀錄時發生錯誤');
    }
  }, [url, token]);

  useEffect(() => {
    load();
  }, [load]);

  const openForm = () => {
    requestIdRef.current = newRequestId();
    setAmount('');
    setReason('');
    setFormError(null);
    setIsAdjusting(true);
  };

  // A changed form is a different adjustment
  const edit = (update: (value: string) => void) => (e: { target: { value: string } }) => {
    requestIdRef.current = newRequestId();
    update(e.target.value);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isWholeNumber(amount, -MAX_ADJUSTMENT, MAX_ADJUSTMENT) || Number(amount) === 0) {
      setFormError('請輸入要增加或減少的金幣，例如 50 或 -20');
      return;
    }
    if (!reason.trim()) {
      setFormError('請填寫原因');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          amount: Number(amount),
          reason: reason.trim(),
          requestId: requestIdRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.code === 'INSUFFICIENT_GOLD' ? data.message : `調整失敗 (HTTP ${res.status})`,
        );
      }
      setHistory(data);
      setIsAdjusting(false);
    } catch (err) {
      // fetch reports a lost connection as TypeError
      setFormError(
        err instanceof TypeError
          ? '連線中斷，請再按一次「儲存調整」，不會重複計算。'
          : err instanceof Error
            ? err.message
            : '調整失敗',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loadError) return <ErrorState title="金幣紀錄載入失敗" message={loadError} onRetry={load} />;
  if (!history) return <LoadingState message="載入金幣紀錄中..." minHeight={120} />;

  return (
    <Box component="section" aria-label="金幣紀錄">
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
        <Box>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            金幣
          </Typography>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {history.gold.toLocaleString()}
          </Typography>
        </Box>
        {!isAdjusting && (
          <Button size="small" variant="outlined" onClick={openForm}>
            調整金幣
          </Button>
        )}
      </Stack>

      {isAdjusting && (
        <Stack component="form" spacing={2} onSubmit={handleSubmit} noValidate sx={{ my: 2 }}>
          {formError && <Alert severity="error">{formError}</Alert>}
          <TextField
            label="增加或減少的金幣"
            helperText="補發 50 填 50，扣回 20 填 -20"
            value={amount}
            onChange={edit(setAmount)}
            size="small"
            autoFocus
            required
          />
          <TextField
            label="原因"
            value={reason}
            onChange={edit(setReason)}
            size="small"
            slotProps={{ htmlInput: { maxLength: 100 } }}
            required
          />
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            <Button onClick={() => setIsAdjusting(false)} disabled={isSubmitting}>
              取消
            </Button>
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? '儲存中...' : '儲存調整'}
            </Button>
          </Stack>
        </Stack>
      )}

      {history.entries.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          還沒有金幣紀錄
        </Typography>
      ) : (
        <TableContainer sx={{ maxHeight: 320 }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {COLUMNS.map((label) => (
                  <TableCell key={label} sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {history.entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatTime(entry.createdAt)}</TableCell>
                  <TableCell>
                    {SOURCE_LABELS[entry.sourceType]}
                    {entry.note && `：${entry.note}`}
                  </TableCell>
                  <TableCell
                    sx={{ fontWeight: 700, color: entry.amount < 0 ? 'error.main' : 'success.main' }}
                  >
                    {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                  </TableCell>
                  <TableCell>{entry.balanceAfter}</TableCell>
                  <TableCell>{entry.operator ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}
