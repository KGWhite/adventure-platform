import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';

interface LostCardDialogProps {
  name: string;
  onClose: () => void;
  onDisable: () => Promise<void>;
  onReplace: () => Promise<void>;
}

/** Asks what to do about a lost card: only turn it off, or also issue a new one. */
export function LostCardDialog({ name, onClose, onDisable, onReplace }: LostCardDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // The parent closes the dialog once the action succeeds
  const run = async (action: () => Promise<void>) => {
    setIsSubmitting(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : '處理失敗，請再試一次');
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={isSubmitting ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>掛失「{name}」的卡片</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <DialogContentText>
          這張卡會立刻不能使用。等級、金幣、裝備和任務都會保留，補發的新卡可以接著玩。
        </DialogContentText>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button onClick={onClose} disabled={isSubmitting}>
          取消
        </Button>
        <Button onClick={() => run(onDisable)} disabled={isSubmitting}>
          只停用
        </Button>
        <Button variant="contained" onClick={() => run(onReplace)} disabled={isSubmitting}>
          停用並補發
        </Button>
      </DialogActions>
    </Dialog>
  );
}
