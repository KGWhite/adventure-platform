import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { AdminPrizeRedemption } from '../../types/prize.js';
import { EmptyState, ErrorState, LoadingState } from '../common/index.js';

const COLUMNS = ['時間', '冒險者', '獎品', '金幣', '經手人', '狀態'];

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });

interface PrizeRedemptionsSectionProps {
  apiUrl: string;
  token: string | null;
  onCancelled: () => void;
}

export function PrizeRedemptionsSection({ apiUrl, token, onCancelled }: PrizeRedemptionsSectionProps) {
  const url = `${apiUrl}/api/v1/admin/prize-redemptions`;
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [redemptions, setRedemptions] = useState<AdminPrizeRedemption[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<AdminPrizeRedemption | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`${url}?search=${encodeURIComponent(appliedSearch)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`無法載入兌換紀錄 (HTTP ${res.status})`);
      setRedemptions(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入兌換紀錄時發生錯誤');
    }
  }, [url, token, appliedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const next = search.trim();
    if (next === appliedSearch) load();
    else setAppliedSearch(next);
  };

  const handleCancel = async () => {
    if (!cancelling) return;
    setIsSubmitting(true);
    setCancelError(null);
    try {
      const res = await fetch(`${url}/${cancelling.id}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.code === 'ALREADY_CANCELLED' ? data.message : `取消失敗 (HTTP ${res.status})`,
        );
      }
      setCancelling(null);
      onCancelled();
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : '取消失敗');
    } finally {
      setIsSubmitting(false);
      await load();
    }
  };

  return (
    <Box component="section" sx={{ mt: 5 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' }, mb: 2 }}
      >
        <Box>
          <Typography variant="h5" component="h2" sx={{ fontWeight: 800 }}>
            兌換紀錄
          </Typography>
          <Typography sx={{ color: 'text.secondary' }}>顯示最近 200 筆</Typography>
        </Box>
        <Stack component="form" direction="row" spacing={1} onSubmit={handleSearch}>
          <TextField
            size="small"
            label="冒險者名稱"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button type="submit" variant="outlined">
            查詢
          </Button>
        </Stack>
      </Stack>

      {loadError ? (
        <ErrorState title="兌換紀錄載入失敗" message={loadError} onRetry={load} />
      ) : redemptions === null ? (
        <LoadingState message="載入兌換紀錄中..." />
      ) : redemptions.length === 0 ? (
        <EmptyState title={appliedSearch ? '沒有符合的紀錄' : '尚無兌換紀錄'} />
      ) : (
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: 3, bgcolor: 'background.paper', borderColor: 'divider', overflowX: 'auto' }}
        >
          <Table sx={{ minWidth: 760 }}>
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
              {redemptions.map((redemption) => (
                <TableRow key={redemption.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatTime(redemption.createdAt)}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{redemption.adventurerName}</TableCell>
                  <TableCell>{redemption.prizeName}</TableCell>
                  <TableCell>{redemption.price}</TableCell>
                  <TableCell>{redemption.redeemedBy ?? '—'}</TableCell>
                  <TableCell>
                    {redemption.cancelledAt ? (
                      `已由 ${redemption.cancelledBy ?? '—'} 取消`
                    ) : (
                      <Button
                        size="small"
                        color="error"
                        aria-label={`取消 ${redemption.adventurerName} 的「${redemption.prizeName}」兌換`}
                        onClick={() => {
                          setCancelError(null);
                          setCancelling(redemption);
                        }}
                      >
                        取消兌換
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={cancelling !== null} onClose={() => setCancelling(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>取消這筆兌換？</DialogTitle>
        <DialogContent dividers>
          {cancelError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {cancelError}
            </Alert>
          )}
          <Typography>
            會退回 {cancelling?.price} 金幣給 {cancelling?.adventurerName}，「{cancelling?.prizeName}
            」的庫存加回 1 個。請先向冒險者收回獎品。取消後不能復原。
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelling(null)} disabled={isSubmitting}>
            保留
          </Button>
          <Button color="error" variant="contained" onClick={handleCancel} disabled={isSubmitting}>
            {isSubmitting ? '取消中...' : '取消兌換'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
