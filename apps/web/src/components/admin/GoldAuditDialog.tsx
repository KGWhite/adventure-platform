import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import type { GoldAudit } from '../../types/gold.js';
import { ErrorState, LoadingState } from '../common/index.js';

interface GoldAuditDialogProps {
  apiUrl: string;
  token: string | null;
  onClose: () => void;
}

/** Checks that every balance equals the total of its ledger entries. */
export function GoldAuditDialog({ apiUrl, token, onClose }: GoldAuditDialogProps) {
  const [audit, setAudit] = useState<GoldAudit | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/api/v1/admin/gold-audit`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`無法對帳 (HTTP ${res.status})`);
      setAudit(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : '對帳時發生錯誤');
    }
  }, [apiUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>金幣對帳</DialogTitle>
      <DialogContent dividers>
        {error ? (
          <ErrorState title="對帳失敗" message={error} onRetry={load} />
        ) : !audit ? (
          <LoadingState message="對帳中..." minHeight={120} />
        ) : audit.mismatches.length === 0 ? (
          <Alert severity="success">
            {audit.checkedCount} 位冒險者的金幣都和紀錄相符。
          </Alert>
        ) : (
          <>
            <Alert severity="warning" sx={{ mb: 2 }}>
              {audit.checkedCount} 位冒險者中，有 {audit.mismatches.length} 位的金幣和紀錄不符。
            </Alert>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {['冒險者', '目前金幣', '紀錄合計', '相差'].map((label) => (
                    <TableCell key={label} sx={{ fontWeight: 700 }}>
                      {label}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {audit.mismatches.map((row) => (
                  <TableRow key={row.adventurerId}>
                    <TableCell>{row.displayName}</TableCell>
                    <TableCell>{row.gold}</TableCell>
                    <TableCell>{row.ledgerTotal}</TableCell>
                    <TableCell>{row.gold - row.ledgerTotal}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>關閉</Button>
      </DialogActions>
    </Dialog>
  );
}
