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
import Typography from '@mui/material/Typography';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import type { Rank } from '../../types/auth.js';
import type { AdminShopItem, EquipmentSlot } from '../../types/shop.js';
import { ITEM_ICONS, SLOT_LABELS, itemIcon, itemStatLabel } from '../../utils/itemIcons.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { isWholeNumber } from './payout.js';

// The venue has one shop
const SHOP_ID = 'shop-01';
const COLUMNS = ['商品', '類型', '能力', '價格', '階級限制', '擁有人數', '寶箱', '上架', ''];

// Same limits as the API
const MAX_STAT = 99;
const MAX_PRICE = 100_000;
const MAX_SORT_ORDER = 999;

interface ItemForm {
  name: string;
  description: string;
  type: EquipmentSlot;
  attack: string;
  defense: string;
  iconKey: string;
  price: string;
  requiredRankCode: string;
  sortOrder: string;
  enabled: boolean;
  inChests: boolean;
}

const toForm = (item: AdminShopItem): ItemForm => ({
  name: item.name,
  description: item.description ?? '',
  type: item.type,
  attack: String(item.attack),
  defense: String(item.defense),
  iconKey: item.iconKey ?? '',
  price: String(item.price),
  requiredRankCode: item.requiredRank?.code ?? '',
  sortOrder: String(item.sortOrder),
  enabled: item.enabled,
  inChests: item.inChests,
});

const toBody = (form: ItemForm) => ({
  ...form,
  name: form.name.trim(),
  description: form.description.trim(),
  attack: Number(form.attack),
  defense: Number(form.defense),
  iconKey: form.iconKey || null,
  price: Number(form.price),
  requiredRankCode: form.requiredRankCode || null,
  sortOrder: Number(form.sortOrder),
});

function validate(form: ItemForm): string | null {
  if (!form.name.trim()) return '請輸入商品名稱';
  if (!isWholeNumber(form.attack, 0, MAX_STAT) || !isWholeNumber(form.defense, 0, MAX_STAT)) {
    return `攻擊與防禦需為 0 到 ${MAX_STAT} 的整數`;
  }
  if (!isWholeNumber(form.price, 0, MAX_PRICE)) return `價格需為 0 到 ${MAX_PRICE} 的整數`;
  if (!isWholeNumber(form.sortOrder, 0, MAX_SORT_ORDER)) {
    return `排列順序需為 0 到 ${MAX_SORT_ORDER} 的整數`;
  }
  return null;
}

export interface AdminShopViewProps {
  apiUrl: string;
  token: string | null;
  ranks: Rank[];
}

export function AdminShopView({ apiUrl, token, ranks }: AdminShopViewProps) {
  const itemsUrl = `${apiUrl}/api/v1/admin/shops/${SHOP_ID}/items`;
  const [items, setItems] = useState<AdminShopItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // editing: the item being edited, or null while creating one
  const [editing, setEditing] = useState<AdminShopItem | null>(null);
  const [form, setForm] = useState<ItemForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(itemsUrl, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`無法載入商品 (HTTP ${res.status})`);
      setItems(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入商品時發生錯誤');
    }
  }, [itemsUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (itemId: string | null, body: ReturnType<typeof toBody>) => {
    const res = await fetch(itemId ? `${itemsUrl}/${itemId}` : itemsUrl, {
      method: itemId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`儲存失敗 (HTTP ${res.status})`);
    await load();
  };

  const openForm = (item: AdminShopItem | null) => {
    setEditing(item);
    setFormError(null);
    const lastPosition = Math.max(0, ...(items ?? []).map((other) => other.sortOrder));
    setForm(
      item
        ? toForm(item)
        : {
            name: '',
            description: '',
            type: 'WEAPON',
            attack: '3',
            defense: '0',
            iconKey: '',
            price: '50',
            requiredRankCode: '',
            sortOrder: String(Math.min(lastPosition + 1, MAX_SORT_ORDER)),
            enabled: true,
            inChests: true,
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
      await save(editing?.itemId ?? null, toBody(form));
      setForm(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggle = async (item: AdminShopItem, enabled: boolean) => {
    setSavingId(item.itemId);
    setActionError(null);
    try {
      await save(item.itemId, toBody({ ...toForm(item), enabled }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '儲存失敗');
    } finally {
      setSavingId(null);
    }
  };

  const field = (key: Exclude<keyof ItemForm, 'enabled' | 'inChests'>, label: string) => ({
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
        title="商店商品 (Shop)"
        subtitle="新增與編輯商店的武器和防具。下架後不能再購買，已擁有的冒險者仍可使用。"
        action={
          <Button
            variant="contained"
            startIcon={<AddOutlinedIcon />}
            onClick={() => openForm(null)}
            disabled={items === null}
            sx={{ borderRadius: 2 }}
          >
            新增商品
          </Button>
        }
      />

      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}

      {loadError ? (
        <ErrorState title="商品載入失敗" message={loadError} onRetry={load} />
      ) : items === null ? (
        <LoadingState message="載入商品中..." />
      ) : items.length === 0 ? (
        <EmptyState title="尚無商品" description="按「新增商品」建立第一個商品。" />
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
              {items.map((item) => (
                <TableRow key={item.itemId} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ fontWeight: 700 }}>
                    {itemIcon(item.iconKey, item.type)} {item.name}
                  </TableCell>
                  <TableCell>{SLOT_LABELS[item.type]}</TableCell>
                  <TableCell>{itemStatLabel(item) || '無'}</TableCell>
                  <TableCell>{item.price} 金幣</TableCell>
                  <TableCell>{item.requiredRank ? `${item.requiredRank.name} 以上` : '不限'}</TableCell>
                  <TableCell>{item.ownerCount} 人</TableCell>
                  <TableCell>{item.inChests ? '會開出' : '不會'}</TableCell>
                  <TableCell>
                    <Switch
                      checked={item.enabled}
                      disabled={savingId === item.itemId}
                      onChange={(e) => handleToggle(item, e.target.checked)}
                      slotProps={{ input: { 'aria-label': `上架「${item.name}」` } }}
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="small" aria-label={`編輯「${item.name}」`} onClick={() => openForm(item)}>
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
          <DialogTitle sx={{ fontWeight: 700 }}>{editing ? '編輯商品' : '新增商品'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              {formError && <Alert severity="error">{formError}</Alert>}
              {editing !== null && editing.ownerCount > 0 && (
                <Alert severity="info">
                  有 {editing.ownerCount} 位冒險者已擁有這件商品，修改攻擊或防禦也會影響他們。
                </Alert>
              )}
              <TextField {...field('name', '商品名稱')} required slotProps={{ htmlInput: { maxLength: 40 } }} />
              <TextField
                {...field('description', '商品說明')}
                multiline
                minRows={2}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  {...field('type', '類型')}
                  select
                  disabled={editing !== null}
                  helperText={editing ? '建立後不能更改' : undefined}
                  onChange={(e) => {
                    const type = e.target.value as EquipmentSlot;
                    // Icons belong to one type
                    setForm((current) => current && { ...current, type, iconKey: '' });
                  }}
                >
                  {Object.entries(SLOT_LABELS).map(([slot, label]) => (
                    <MenuItem key={slot} value={slot}>
                      {label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField {...field('iconKey', '圖示')} select slotProps={emptyOptionSelect}>
                  <MenuItem value="">預設</MenuItem>
                  {Object.entries(ITEM_ICONS[form?.type ?? 'WEAPON']).map(([key, icon]) => (
                    <MenuItem key={key} value={key}>
                      {icon}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField {...field('attack', '攻擊')} slotProps={numberInput} />
                <TextField {...field('defense', '防禦')} slotProps={numberInput} />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField {...field('price', '價格（金幣）')} slotProps={numberInput} />
                <TextField
                  {...field('sortOrder', '排列順序')}
                  slotProps={numberInput}
                  helperText="數字小的排在前面"
                />
              </Stack>
              <TextField {...field('requiredRankCode', '階級限制')} select slotProps={emptyOptionSelect}>
                <MenuItem value="">不限</MenuItem>
                {ranks.map((rank) => (
                  <MenuItem key={rank.id} value={rank.code}>
                    {rank.name} 以上
                  </MenuItem>
                ))}
              </TextField>
              <div>
                <FormControlLabel
                  label="可以從寶箱開出"
                  control={
                    <Switch
                      checked={form?.inChests ?? false}
                      onChange={(e) =>
                        setForm((current) => current && { ...current, inChests: e.target.checked })
                      }
                    />
                  }
                />
                <Typography variant="body2" color="text.secondary">
                  從寶箱得到時不受階級限制。下架但保留這個選項，就是寶箱限定款。
                </Typography>
              </div>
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
