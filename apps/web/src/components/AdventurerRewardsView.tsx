import { useCallback, useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import { useAuth } from '../context/AuthContext.js';
import { useNavigation } from '../router/Router.js';
import type { Prize, PrizeRedemption } from '../types/prize.js';
import { prizeIcon } from '../utils/prizes.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from './common/index.js';

/**
 * Read-only prize list and the adventurer's own redemptions. Prizes are
 * redeemed on site: staff scan the adventurer card at the prize station.
 */
export function AdventurerRewardsView() {
  const { navigate } = useNavigation();
  const { apiUrl, token } = useAuth();
  const [prizes, setPrizes] = useState<Prize[] | null>(null);
  const [redemptions, setRedemptions] = useState<PrizeRedemption[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [prizesRes, mineRes] = await Promise.all([
        fetch(`${apiUrl}/api/v1/prizes`),
        fetch(`${apiUrl}/api/v1/prizes/redemptions/mine`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      const failed = [prizesRes, mineRes].find((res) => !res.ok);
      if (failed) throw new Error(`獎品載入失敗 (HTTP ${failed.status})`);
      setRedemptions(await mineRes.json());
      setPrizes(await prizesRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : '連線逾時或網路錯誤，請稍後再試。');
    }
  }, [apiUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box sx={{ width: '100%', py: { xs: 2, sm: 3 } }}>
      <PageHeader
        title="公會獎勵兌換所"
        subtitle="用冒險得到的金幣兌換獎品。功績不會因為兌換而減少。"
        action={
          <Button
            variant="outlined"
            startIcon={<ArrowBackOutlinedIcon />}
            onClick={() => navigate('/user')}
            sx={{ borderRadius: 2 }}
          >
            返回總覽
          </Button>
        }
      />

      <Alert severity="info" sx={{ mb: 3, borderRadius: 2 }}>
        請攜帶冒險者卡到現場的兌換所，由工作人員刷卡兌換並當場領取獎品。
      </Alert>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : prizes === null ? (
        <LoadingState message="載入獎品中..." />
      ) : (
        <>
          {prizes.length === 0 ? (
            <EmptyState title="目前沒有開放兌換的獎品" description="請稍後再回來看看。" />
          ) : (
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' },
              }}
            >
              {prizes.map((prize) => (
                <Card key={prize.id} variant="outlined" sx={{ borderRadius: 3, borderColor: 'divider' }}>
                  <CardContent>
                    <Typography sx={{ fontSize: '2.5rem', lineHeight: 1.2 }}>
                      {prizeIcon(prize.iconKey)}
                    </Typography>
                    <Typography variant="h6" component="h2" sx={{ fontWeight: 800 }}>
                      {prize.name}
                    </Typography>
                    {prize.description && (
                      <Typography sx={{ color: 'text.secondary' }}>{prize.description}</Typography>
                    )}
                    <Typography sx={{ mt: 1, fontWeight: 700 }}>{prize.price} 金幣</Typography>
                    <Typography sx={{ color: 'text.secondary' }}>
                      {prize.stock > 0 ? `剩 ${prize.stock} 個` : '已換完'}・每人限 {prize.perPersonLimit} 個
                      {prize.requiredRank && `・${prize.requiredRank.name} 以上`}
                    </Typography>
                  </CardContent>
                </Card>
              ))}
            </Box>
          )}

          <Typography variant="h5" component="h2" sx={{ fontWeight: 800, mt: 4, mb: 2 }}>
            我的兌換紀錄
          </Typography>
          {redemptions.length === 0 ? (
            <Typography sx={{ color: 'text.secondary' }}>還沒有兌換過獎品。</Typography>
          ) : (
            <Stack spacing={1}>
              {redemptions.map((redemption) => (
                <Stack
                  key={redemption.id}
                  direction="row"
                  spacing={2}
                  sx={{ alignItems: 'center', py: 1, borderBottom: '1px solid', borderColor: 'divider' }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700 }}>{redemption.prizeName}</Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {new Date(redemption.createdAt).toLocaleString('zh-TW', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </Typography>
                  </Box>
                  {redemption.cancelledAt && <Chip size="small" label="已取消，金幣已退回" />}
                  <Typography>{redemption.price} 金幣</Typography>
                </Stack>
              ))}
            </Stack>
          )}
        </>
      )}
    </Box>
  );
}
