import { useCallback, useEffect, useRef, useState } from 'react';
import { playScanFeedback } from '../utils/scanFeedback.js';
import { isWebNfcSupported } from './useNfcScanner.js';

export type NfcWriteStatus = 'idle' | 'waiting' | 'done';

function describeError(err: unknown): string {
  switch (err instanceof DOMException ? err.name : '') {
    case 'NotAllowedError':
      return '沒有 NFC 權限，請在瀏覽器的網站設定中允許 NFC。';
    case 'NotReadableError':
      return '手機的 NFC 沒有開啟，請到系統設定打開。';
    case 'NotSupportedError':
      return '這支手機沒有 NFC，或這張卡片不支援寫入。';
    default:
      return '寫入失敗，請把卡片貼穩後再試一次。';
  }
}

/** Writes one link to the next NFC tag. Chrome on Android over HTTPS only. */
export function useNfcWriter() {
  const [status, setStatus] = useState<NfcWriteStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Stable so callers can release the reader from an effect
  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus('idle');
    setError(null);
  }, []);

  const write = async (link: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setStatus('waiting');
    try {
      const reader = new (window as any).NDEFReader();
      // Scanning until stop() keeps Android from opening the new link while the
      // card is still against the phone
      await reader.scan({ signal: controller.signal });
      await reader.write(
        { records: [{ recordType: 'url', data: link }] },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      playScanFeedback();
      setStatus('done');
    } catch (err) {
      if (controller.signal.aborted) return; // Cancelled or replaced by a newer write
      controller.abort();
      setError(describeError(err));
      setStatus('idle');
    }
  };

  useEffect(() => () => abortRef.current?.abort(), []);

  return { supported: isWebNfcSupported(), status, error, write, stop };
}
