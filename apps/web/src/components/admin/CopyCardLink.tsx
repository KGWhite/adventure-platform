import { useState } from 'react';
import Button from '@mui/material/Button';
import { cardLink } from '../../utils/scanPayload.js';

/** Copies the link to write to an NFC tag or print as a QR code. */
export function CopyCardLink({ kind, value }: { kind: 'player' | 'action'; value: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const link = cardLink(kind, value);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setStatus('copied');
      setTimeout(() => setStatus('idle'), 2000);
    } catch {
      setStatus('failed'); // Clipboard needs HTTPS and permission; show the link instead
    }
  };

  return (
    <>
      <Button size="small" onClick={handleCopy} aria-label={`複製 ${value} 的卡片網址`}>
        {status === 'copied' ? '已複製' : '複製網址'}
      </Button>
      {status === 'failed' && <code>{link}</code>}
    </>
  );
}
