import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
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
import PersonAddOutlinedIcon from '@mui/icons-material/PersonAddOutlined';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { ResetPasswordDialog } from './ResetPasswordDialog.js';

const MIN_PASSWORD_LENGTH = 8;

interface StaffAccount {
  id: string;
  username: string;
  isGuildManager: boolean;
  createdAt: string;
}

export interface AdminStaffViewProps {
  apiUrl: string;
  token: string | null;
}

export function AdminStaffView({ apiUrl, token }: AdminStaffViewProps) {
  const [staff, setStaff] = useState<StaffAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isGuildManager, setIsGuildManager] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);

  const loadStaff = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/users/staff`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`無法載入工作人員名單 (HTTP ${res.status})`);
      setStaff(await res.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入工作人員名單時發生錯誤');
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const openCreate = () => {
    setUsername('');
    setPassword('');
    setIsGuildManager(false);
    setCreateError(null);
    setNotice(null);
    setCreateOpen(true);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const name = username.trim();
    if (!name) {
      setCreateError('請輸入帳號');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setCreateError(`密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元`);
      return;
    }

    setIsSubmitting(true);
    setCreateError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/users/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ username: name, password, isGuildManager }),
      });
      if (res.status === 409) throw new Error(`帳號「${name}」已經有人使用`);
      if (!res.ok) throw new Error(`建立失敗 (HTTP ${res.status})`);

      setCreateOpen(false);
      setNotice(`已建立工作人員帳號「${name}」，現在可以用它登入。`);
      await loadStaff();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '建立失敗');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManagerChange = async (account: StaffAccount, next: boolean) => {
    setUpdatingId(account.id);
    setUpdateError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/users/staff/${account.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isGuildManager: next }),
      });
      if (!res.ok) throw new Error(`更新「${account.username}」失敗 (HTTP ${res.status})`);
      await loadStaff();
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : '更新失敗');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleResetPassword = async (account: StaffAccount, newPassword: string) => {
    const res = await fetch(`${apiUrl}/api/v1/users/staff/${account.id}/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: newPassword }),
    });
    if (!res.ok) throw new Error(`重設失敗 (HTTP ${res.status})`);
    setResetTarget(null);
    setNotice(`已重設「${account.username}」的密碼，請把新密碼告訴對方。`);
  };

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="工作人員管理 (Staff)"
        subtitle="建立可登入工作人員總控台的帳號，用來操作公會、商店、Boss 與狀態查詢崗位。"
        action={
          <Button
            variant="contained"
            color="primary"
            startIcon={<PersonAddOutlinedIcon />}
            onClick={openCreate}
            sx={{ borderRadius: 2 }}
          >
            新增工作人員
          </Button>
        }
      />

      {notice && (
        <Alert severity="success" onClose={() => setNotice(null)} sx={{ mb: 2 }}>
          {notice}
        </Alert>
      )}

      {updateError && (
        <Alert severity="error" onClose={() => setUpdateError(null)} sx={{ mb: 2 }}>
          {updateError}
        </Alert>
      )}

      {loadError ? (
        <ErrorState title="名單載入失敗" message={loadError} onRetry={loadStaff} />
      ) : staff === null ? (
        <LoadingState message="載入工作人員名單中..." />
      ) : staff.length === 0 ? (
        <EmptyState title="尚無工作人員" description="按「新增工作人員」建立第一個帳號。" />
      ) : (
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: 3, bgcolor: 'background.paper', borderColor: 'divider', overflowX: 'auto' }}
        >
          <Table>
            <TableHead sx={{ bgcolor: 'rgba(240, 233, 218, 0.6)' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.95rem' }}>帳號</TableCell>
                <TableCell sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.95rem' }}>公會管理員（可審核晉升）</TableCell>
                <TableCell sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.95rem' }}>建立時間</TableCell>
                <TableCell sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.95rem' }}>密碼</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {staff.map((account) => (
                <TableRow key={account.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ fontWeight: 700 }}>{account.username}</TableCell>
                  <TableCell>
                    <Switch
                      checked={account.isGuildManager}
                      disabled={updatingId === account.id}
                      onChange={(e) => handleManagerChange(account, e.target.checked)}
                      slotProps={{ input: { 'aria-label': `${account.username} 是公會管理員` } }}
                    />
                  </TableCell>
                  <TableCell sx={{ color: 'text.secondary' }}>
                    {new Date(account.createdAt).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <Button
                      size="small"
                      aria-label={`重設 ${account.username} 的密碼`}
                      onClick={() => {
                        setNotice(null);
                        setResetTarget(account);
                      }}
                    >
                      重設密碼
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {resetTarget && (
        <ResetPasswordDialog
          username={resetTarget.username}
          minLength={MIN_PASSWORD_LENGTH}
          onClose={() => setResetTarget(null)}
          onSubmit={(newPassword) => handleResetPassword(resetTarget, newPassword)}
        />
      )}

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="xs" fullWidth>
        <form onSubmit={handleCreate} noValidate>
          <DialogTitle sx={{ fontWeight: 700 }}>新增工作人員</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              {createError && <Alert severity="error">{createError}</Alert>}
              <TextField
                label="帳號"
                fullWidth
                required
                autoFocus
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <TextField
                label="密碼"
                type="password"
                fullWidth
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                helperText={`至少 ${MIN_PASSWORD_LENGTH} 個字元，請另外告知工作人員`}
              />
              <FormControlLabel
                control={
                  <Checkbox checked={isGuildManager} onChange={(e) => setIsGuildManager(e.target.checked)} />
                }
                label="公會管理員（可審核晉升）"
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCreateOpen(false)} disabled={isSubmitting}>
              取消
            </Button>
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? '建立中...' : '建立帳號'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}
