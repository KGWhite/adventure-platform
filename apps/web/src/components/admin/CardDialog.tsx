import { useEffect } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ContactlessOutlinedIcon from '@mui/icons-material/ContactlessOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { useNfcWriter } from '../../hooks/useNfcWriter.js';
import type { PhysicalCard } from '../../types/card.js';
import { printCards } from '../../utils/printCards.js';
import { cardLink, cardOrigin, isCardSiteConfigured } from '../../utils/scanPayload.js';
import { CardQrCode } from './CardQrCode.js';
import { CopyCardLink } from './CopyCardLink.js';

interface CardDialogProps {
  card: PhysicalCard;
  onClose: () => void;
  /** Shown after a registration, to go on with the next adventurer */
  onNext?: () => void;
}

/** Makes one physical card: print its QR code and write its link to an NFC tag. */
export function CardDialog({ card, onClose, onNext }: CardDialogProps) {
  const { supported, status, error, write, stop } = useNfcWriter();
  const link = cardLink(card.kind, card.value);

  // Never write the previous card's link after switching cards
  useEffect(() => stop, [link, stop]);

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 800, fontSize: '1.25rem', overflowWrap: 'anywhere' }}>
        製卡：{card.title}
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ alignItems: 'center' }}>
          <Box sx={{ width: 220, maxWidth: '100%', '& svg': { width: '100%', height: 'auto' } }}>
            <CardQrCode link={link} />
          </Box>

          <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center' }}>
            只能在 {new URL(cardOrigin()).host} 使用
          </Typography>

          {!isCardSiteConfigured() && (
            <Alert severity="warning" sx={{ width: '100%' }}>
              尚未設定正式網域，卡片會寫入目前的網址。換網址後卡片就不能用，請先不要大量製卡。
            </Alert>
          )}

          <Button
            fullWidth
            variant="contained"
            startIcon={<PrintOutlinedIcon />}
            onClick={() => printCards([card])}
          >
            列印卡片
          </Button>

          {supported ? (
            <Button
              fullWidth
              variant="outlined"
              startIcon={<ContactlessOutlinedIcon />}
              onClick={() => (status === 'waiting' ? stop() : write(link))}
            >
              {status === 'waiting' ? '取消寫入' : status === 'done' ? '再寫一張' : '寫入 NFC'}
            </Button>
          ) : (
            <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center' }}>
              要寫入 NFC，請用 Android 手機的 Chrome 開啟這個頁面。
            </Typography>
          )}

          {status === 'waiting' && (
            <Alert severity="info" sx={{ width: '100%' }}>
              請把 NFC 卡片或貼紙貼在手機背面，原有內容會被覆蓋。
            </Alert>
          )}
          {status === 'done' && (
            <Alert severity="success" sx={{ width: '100%' }}>
              寫入完成，請先拿開卡片。
            </Alert>
          )}
          {error && (
            <Alert severity="error" sx={{ width: '100%' }}>
              {error}
            </Alert>
          )}

          <CopyCardLink kind={card.kind} value={card.value} />
        </Stack>
      </DialogContent>
      <DialogActions>
        {onNext && <Button onClick={onNext}>登記下一位</Button>}
        <Button onClick={onClose}>完成</Button>
      </DialogActions>
    </Dialog>
  );
}
