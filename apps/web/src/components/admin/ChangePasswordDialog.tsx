import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useAuth } from '../../context/AuthContext.js';

const MIN_PASSWORD_LENGTH = 8;

/** Lets the signed-in administrator change their own password. */
export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const { user, changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeated, setRepeated] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!current) {
      setError('請輸入目前的密碼');
      return;
    }
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`新密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元`);
      return;
    }
    if (next !== repeated) {
      setError('兩次輸入的新密碼不一樣');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await changePassword(current, next);
      setIsDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更改失敗');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={isSubmitting ? undefined : onClose} maxWidth="xs" fullWidth>
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle sx={{ fontWeight: 700 }}>更改我的密碼</DialogTitle>
        <DialogContent dividers>
          {isDone ? (
            <Alert severity="success">密碼已更改。你在其他裝置上都要重新登入。</Alert>
          ) : (
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              {error && <Alert severity="error">{error}</Alert>}
              {/* Tells password managers which account this is */}
              <input type="text" autoComplete="username" value={user?.username ?? ''} readOnly hidden />
              <TextField
                label="目前的密碼"
                type="password"
                fullWidth
                required
                autoFocus
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
              <TextField
                label="新密碼"
                type="password"
                fullWidth
                required
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
                helperText={`至少 ${MIN_PASSWORD_LENGTH} 個字元`}
              />
              <TextField
                label="再輸入一次新密碼"
                type="password"
                fullWidth
                required
                autoComplete="new-password"
                value={repeated}
                onChange={(e) => setRepeated(e.target.value)}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={isSubmitting}>
            {isDone ? '完成' : '取消'}
          </Button>
          {!isDone && (
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? '更改中...' : '更改密碼'}
            </Button>
          )}
        </DialogActions>
      </form>
    </Dialog>
  );
}
