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
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import type { Rank } from '../../types/auth.js';
import type { AdminPrize } from '../../types/prize.js';
import { PRIZE_ICONS, prizeIcon } from '../../utils/prizes.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { isWholeNumber } from './payout.js';
import { PrizeRedemptionsSection } from './PrizeRedemptionsSection.js';

const COLUMNS = ['獎品', '金幣', '庫存', '每人上限', '階級限制', '已兌換', '開放', ''];

// Same limits as the API
const MAX_PRICE = 100_000;
const MAX_STOCK = 10_000;
const MAX_PER_PERSON = 100;
const MAX_SORT_ORDER = 999;

interface PrizeForm {
  name: string;
  description: string;
  iconKey: string;
  price: string;
  stock: string;
  perPersonLimit: string;
  requiredRankCode: string;
  sortOrder: string;
  enabled: boolean;
}

const toForm = (prize: AdminPrize): PrizeForm => ({
  name: prize.name,
  description: prize.description ?? '',
  iconKey: prize.iconKey ?? '',
  price: String(prize.price),
  stock: String(prize.stock),
  perPersonLimit: String(prize.perPersonLimit),
  requiredRankCode: prize.requiredRank?.code ?? '',
  sortOrder: String(prize.sortOrder),
  enabled: prize.enabled,
});

// Stock is only sent when creating; afterwards it has its own adjustment
const toBody = ({ stock: _stock, ...form }: PrizeForm) => ({
  ...form,
  name: form.name.trim(),
  description: form.description.trim(),
  iconKey: form.iconKey || null,
  price: Number(form.price),
  perPersonLimit: Number(form.perPersonLimit),
  requiredRankCode: form.requiredRankCode || null,
  sortOrder: Number(form.sortOrder),
});

function validate(form: PrizeForm): string | null {
  if (!form.name.trim()) return '請輸入獎品名稱';
  if (!isWholeNumber(form.price, 1, MAX_PRICE)) return `所需金幣需為 1 到 ${MAX_PRICE} 的整數`;
  if (!isWholeNumber(form.stock, 0, MAX_STOCK)) return `庫存需為 0 到 ${MAX_STOCK} 的整數`;
  if (!isWholeNumber(form.perPersonLimit, 1, MAX_PER_PERSON)) {
    return `每人上限需為 1 到 ${MAX_PER_PERSON} 的整數`;
  }
  if (!isWholeNumber(form.sortOrder, 0, MAX_SORT_ORDER)) {
    return `排列順序需為 0 到 ${MAX_SORT_ORDER} 的整數`;
  }
  return null;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : '儲存失敗');

export interface AdminPrizesViewProps {
  apiUrl: string;
  token: string | null;
  ranks: Rank[];
}

export function AdminPrizesView({ apiUrl, token, ranks }: AdminPrizesViewProps) {
  const prizesUrl = `${apiUrl}/api/v1/admin/prizes`;
  const [prizes, setPrizes] = useState<AdminPrize[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // editing: the prize being edited, or null while creating one
  const [editing, setEditing] = useState<AdminPrize | null>(null);
  const [form, setForm] = useState<PrizeForm | null>(null);
  const [stocking, setStocking] = useState<AdminPrize | null>(null);
  const [stockChange, setStockChange] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(prizesUrl, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`無法載入獎品 (HTTP ${res.status})`);
      setPrizes(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入獎品時發生錯誤');
    }
  }, [prizesUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async (method: 'POST' | 'PUT', path: string, body: object) => {
    const res = await fetch(`${prizesUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(
        data.code === 'STOCK_OUT_OF_RANGE' ? data.message : `儲存失敗 (HTTP ${res.status})`,
      );
    }
    await load();
  };

  const openForm = (prize: AdminPrize | null) => {
    setEditing(prize);
    setFormError(null);
    const lastPosition = Math.max(0, ...(prizes ?? []).map((other) => other.sortOrder));
    setForm(
      prize
        ? toForm(prize)
        : {
            name: '',
            description: '',
            iconKey: '',
            price: '150',
            stock: '10',
            perPersonLimit: '1',
            requiredRankCode: '',
            sortOrder: String(Math.min(lastPosition + 1, MAX_SORT_ORDER)),
            enabled: true,
          },
    );
  };

  const openStock = (prize: AdminPrize) => {
    setStocking(prize);
    setStockChange('');
    setFormError(null);
  };

  const submit = async (problem: string | null, action: () => Promise<void>) => {
    setFormError(problem);
    if (problem) return;
    setIsSubmitting(true);
    try {
      await action();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    submit(validate(form), async () => {
      if (editing) await send('PUT', `/${editing.id}`, toBody(form));
      else await send('POST', '', { ...toBody(form), stock: Number(form.stock) });
      setForm(null);
    });
  };

  const handleStock = (e: FormEvent) => {
    e.preventDefault();
    if (!stocking) return;
    const valid = isWholeNumber(stockChange, -MAX_STOCK, MAX_STOCK) && Number(stockChange) !== 0;
    submit(valid ? null : '請輸入要增加或減少的數量，例如 10 或 -3', async () => {
      await send('POST', `/${stocking.id}/stock`, { change: Number(stockChange) });
      setStocking(null);
    });
  };

  const handleToggle = async (prize: AdminPrize, enabled: boolean) => {
    setSavingId(prize.id);
    setActionError(null);
    try {
      await send('PUT', `/${prize.id}`, toBody({ ...toForm(prize), enabled }));
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setSavingId(null);
    }
  };

  const field = (key: Exclude<keyof PrizeForm, 'enabled'>, label: string) => ({
    label,
    fullWidth: true,
    value: form?.[key] ?? '',
    onChange: (e: { target: { value: string } }) =>
      setForm((current) => current && { ...current, [key]: e.target.value }),
  });
  const numberInput = { htmlInput: { inputMode: 'numeric' as const } };
  const emptyOptionSelect = { select: { displayEmpty: true }, inputLabel: { shrink: true } };

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="獎品兌換 (Prizes)"
        subtitle="設定冒險者可以用金幣兌換的獎品，並查詢兌換紀錄。"
        action={
          <Button
            variant="contained"
            startIcon={<AddOutlinedIcon />}
            onClick={() => openForm(null)}
            disabled={prizes === null}
            sx={{ borderRadius: 2 }}
          >
            新增獎品
          </Button>
        }
      />

      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}

      {loadError ? (
        <ErrorState title="獎品載入失敗" message={loadError} onRetry={load} />
      ) : prizes === null ? (
        <LoadingState message="載入獎品中..." />
      ) : prizes.length === 0 ? (
        <EmptyState title="尚無獎品" description="按「新增獎品」建立第一個獎品。" />
      ) : (
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: 3, bgcolor: 'background.paper', borderColor: 'divider', overflowX: 'auto' }}
        >
          <Table sx={{ minWidth: 860 }}>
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
              {prizes.map((prize) => (
                <TableRow key={prize.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {prizeIcon(prize.iconKey)} {prize.name}
                  </TableCell>
                  <TableCell>{prize.price}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {prize.stock > 0 ? prize.stock : '已換完'}
                    <Button
                      size="small"
                      aria-label={`調整「${prize.name}」庫存`}
                      onClick={() => openStock(prize)}
                      sx={{ ml: 1 }}
                    >
                      調整
                    </Button>
                  </TableCell>
                  <TableCell>{prize.perPersonLimit}</TableCell>
                  <TableCell>{prize.requiredRank ? `${prize.requiredRank.name} 以上` : '不限'}</TableCell>
                  <TableCell>{prize.redeemedCount}</TableCell>
                  <TableCell>
                    <Switch
                      checked={prize.enabled}
                      disabled={savingId === prize.id}
                      onChange={(e) => handleToggle(prize, e.target.checked)}
                      slotProps={{ input: { 'aria-label': `開放「${prize.name}」` } }}
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="small" aria-label={`編輯「${prize.name}」`} onClick={() => openForm(prize)}>
                      編輯
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <PrizeRedemptionsSection apiUrl={apiUrl} token={token} onCancelled={load} />

      <Dialog open={form !== null} onClose={() => setForm(null)} maxWidth="sm" fullWidth>
        <form onSubmit={handleSubmit} noValidate>
          <DialogTitle sx={{ fontWeight: 700 }}>{editing ? '編輯獎品' : '新增獎品'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              {formError && <Alert severity="error">{formError}</Alert>}
              <TextField {...field('name', '獎品名稱')} required slotProps={{ htmlInput: { maxLength: 40 } }} />
              <TextField
                {...field('description', '獎品說明')}
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField {...field('iconKey', '圖示')} select slotProps={emptyOptionSelect}>
                  <MenuItem value="">🎁 預設</MenuItem>
                  {Object.entries(PRIZE_ICONS).map(([key, icon]) => (
                    <MenuItem key={key} value={key}>
                      {icon}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField {...field('price', '所需金幣')} slotProps={numberInput} />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  {...field('stock', '庫存')}
                  slotProps={numberInput}
                  disabled={editing !== null}
                  helperText={editing ? '請用列表上的「調整」修改庫存' : undefined}
                />
                <TextField {...field('perPersonLimit', '每人上限')} slotProps={numberInput} />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField {...field('requiredRankCode', '階級限制')} select slotProps={emptyOptionSelect}>
                  <MenuItem value="">不限</MenuItem>
                  {ranks.map((rank) => (
                    <MenuItem key={rank.id} value={rank.code}>
                      {rank.name} 以上
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  {...field('sortOrder', '排列順序')}
                  slotProps={numberInput}
                  helperText="數字小的排在前面"
                />
              </Stack>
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

      <Dialog open={stocking !== null} onClose={() => setStocking(null)} maxWidth="xs" fullWidth>
        <form onSubmit={handleStock} noValidate>
          <DialogTitle sx={{ fontWeight: 700 }}>調整「{stocking?.name}」庫存</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {formError && <Alert severity="error">{formError}</Alert>}
              <Typography>目前庫存：{stocking?.stock}</Typography>
              <TextField
                label="增加或減少的數量"
                helperText="補貨 10 個填 10，減少 3 個填 -3"
                value={stockChange}
                onChange={(e) => setStockChange(e.target.value)}
                autoFocus
                fullWidth
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setStocking(null)} disabled={isSubmitting}>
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
