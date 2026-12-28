import { useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';

interface ResetPasswordDialogProps {
  username: string;
  minLength: number;
  onClose: () => void;
  onSubmit: (password: string) => Promise<void>;
}

/** Sets a new password for a staff account. */
export function ResetPasswordDialog({
  username,
  minLength,
  onClose,
  onSubmit,
}: ResetPasswordDialogProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // The parent closes the dialog once the password is saved
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < minLength) {
      setError(`密碼至少需要 ${minLength} 個字元`);
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await onSubmit(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : '重設失敗');
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={isSubmitting ? undefined : onClose} maxWidth="xs" fullWidth>
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
          重設「{username}」的密碼
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="新密碼"
              type="password"
              fullWidth
              required
              autoFocus
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              helperText={`至少 ${minLength} 個字元。重設後，這個帳號在所有裝置上都要重新登入。`}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={isSubmitting}>
            取消
          </Button>
          <Button type="submit" variant="contained" disabled={isSubmitting}>
            {isSubmitting ? '重設中...' : '重設密碼'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
