import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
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
import type { PromotionRequest, PromotionRequestStatus } from '../../types/promotion.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';

const STATUS_LABELS: Record<PromotionRequestStatus, string> = {
  PENDING: '待審核',
  APPROVED: '已核准',
  REJECTED: '已退回',
};

const STATUS_COLORS = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'default' } as const;

const COLUMNS = ['冒險者', '晉升', '功績', '狀態', '送出', '審核'];

export interface AdminPromotionsViewProps {
  apiUrl: string;
  token: string | null;
  onReviewed: () => void;
}

export function AdminPromotionsView({ apiUrl, token, onReviewed }: AdminPromotionsViewProps) {
  const [filter, setFilter] = useState<PromotionRequestStatus | 'ALL'>('PENDING');
  const [requests, setRequests] = useState<PromotionRequest[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<PromotionRequest | null>(null);
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const query = filter === 'ALL' ? '' : `?status=${filter}`;
      const res = await fetch(`${apiUrl}/api/v1/promotions${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`無法載入晉升申請 (HTTP ${res.status})`);
      setRequests(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入晉升申請時發生錯誤');
    }
  }, [apiUrl, token, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (request: PromotionRequest, action: 'approve' | 'reject') => {
    setIsSubmitting(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/promotions/${request.id}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(action === 'reject' ? { note } : {}),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || `審核失敗 (HTTP ${res.status})`);
      }
      const { displayName } = request.adventurer;
      setNotice(
        action === 'approve'
          ? `${displayName} 已晉升 ${request.toRank.name}，下次到公會掃卡時會播放晉升儀式。`
          : `已退回 ${displayName} 的晉升申請。`,
      );
      onReviewed();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '審核失敗');
    } finally {
      setRejecting(null);
      setIsSubmitting(false);
      await load();
    }
  };

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="晉升審核 (Promotions)"
        subtitle="核准或退回冒險者的階級晉升申請。功績不會因晉升而扣除。"
        action={
          <TextField
            select
            size="small"
            label="狀態"
            value={filter}
            onChange={(e) => setFilter(e.target.value as PromotionRequestStatus | 'ALL')}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="ALL">全部</MenuItem>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <MenuItem key={value} value={value}>
                {label}
              </MenuItem>
            ))}
          </TextField>
        }
      />

      {notice && (
        <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}
      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}

      {loadError ? (
        <ErrorState title="晉升申請載入失敗" message={loadError} onRetry={load} />
      ) : requests === null ? (
        <LoadingState message="載入晉升申請中..." />
      ) : requests.length === 0 ? (
        <EmptyState
          title={filter === 'PENDING' ? '目前沒有待審核的申請' : '沒有符合的申請'}
          description="工作人員在公會櫃台送出晉升申請後會出現在這裡。"
        />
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
              {requests.map((request) => (
                <TableRow key={request.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ fontWeight: 700 }}>{request.adventurer.displayName}</TableCell>
                  <TableCell>
                    {request.fromRank.name} → {request.toRank.name}
                  </TableCell>
                  <TableCell>{request.adventurer.merit}</TableCell>
                  <TableCell>
                    <Chip size="small" label={STATUS_LABELS[request.status]} color={STATUS_COLORS[request.status]} />
                  </TableCell>
                  <TableCell>
                    {request.requestedBy ?? '—'}
                    <Typography variant="body2" color="text.secondary">
                      {new Date(request.createdAt).toLocaleString()}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    {request.examWaiverReason && (
                      <Typography variant="body2" color="text.secondary">
                        免考核：{request.examWaiverReason}
                      </Typography>
                    )}
                    {request.status === 'PENDING' ? (
                      <Stack direction="row" spacing={1}>
                        <Button
                          size="small"
                          variant="contained"
                          disabled={isSubmitting}
                          onClick={() => review(request, 'approve')}
                        >
                          核准
                        </Button>
                        <Button
                          size="small"
                          disabled={isSubmitting}
                          onClick={() => {
                            setNote('');
                            setRejecting(request);
                          }}
                        >
                          退回
                        </Button>
                      </Stack>
                    ) : (
                      <>
                        {request.reviewedBy ?? '—'}
                        {request.reviewNote && (
                          <Typography variant="body2" color="text.secondary">
                            原因：{request.reviewNote}
                          </Typography>
                        )}
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={rejecting !== null} onClose={() => setRejecting(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>退回 {rejecting?.adventurer.displayName} 的申請</DialogTitle>
        <DialogContent dividers>
          <TextField
            label="退回原因（選填）"
            fullWidth
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 200 } }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejecting(null)} disabled={isSubmitting}>
            取消
          </Button>
          <Button
            variant="contained"
            disabled={isSubmitting}
            onClick={() => rejecting && review(rejecting, 'reject')}
          >
            確認退回
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
