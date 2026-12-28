import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { parseCardPath } from '../utils/scanPayload.js';

const CONTENT = {
  player: {
    icon: '🛡️',
    title: '這是冒險者卡',
    text: '請把卡片帶到公會櫃台、商店或 Boss 關卡，交給工作人員掃描。',
  },
  card: {
    icon: '✨',
    title: '這是行動卡',
    text: '挑戰 Boss 時，把卡片交給工作人員掃描就能出招。',
  },
  unknown: {
    icon: '❔',
    title: '無法辨識這張卡',
    text: '請把卡片交給公會櫃台的工作人員確認。',
  },
};

/**
 * What a phone shows when it opens a card link by itself (iPhone background
 * NFC reading, or a camera app). It only explains the card: scanning for the
 * game happens inside the stations.
 */
export function CardLandingView({ path }: { path: string }) {
  const { icon, title, text } = CONTENT[parseCardPath(path)?.kind ?? 'unknown'];

  return (
    <Box
      component="main"
      sx={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        p: 4,
        textAlign: 'center',
      }}
    >
      <Box aria-hidden sx={{ fontSize: 72, lineHeight: 1 }}>
        {icon}
      </Box>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 800 }}>
        {title}
      </Typography>
      <Typography sx={{ color: 'text.secondary', fontSize: '1.1rem', maxWidth: 360 }}>{text}</Typography>
    </Box>
  );
}
