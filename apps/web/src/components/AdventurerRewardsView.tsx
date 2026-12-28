import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.js';
import type { Prize, PrizeRedemption } from '../types/prize.js';
import { prizeIcon } from '../utils/prizes.js';
import { requiredRankLabel } from '../utils/rankLabel.js';
import { AdventurerPage, LoadFailed } from './adventurer/index.js';
import { PixelIcon } from './pixel/PixelIcon.js';

/**
 * Read-only prize list and the adventurer's own redemptions. Prizes are
 * redeemed on site: staff scan the adventurer card at the prize station.
 */
export function AdventurerRewardsView() {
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
    <AdventurerPage title="獎勵兌換所">
      <p className="pixel-window">
        用冒險得到的金幣換獎品，功績不會減少。帶冒險者證到現場的兌換所，由工作人員刷卡兌換。
      </p>

      {error ? (
        <LoadFailed message={error} onRetry={load} />
      ) : prizes === null ? (
        <p className="pixel-window">載入中</p>
      ) : (
        <>
          {prizes.length === 0 && (
            <p className="pixel-window">目前沒有開放兌換的獎品，請稍後再來看看。</p>
          )}
          {prizes.map((prize) => (
            <section key={prize.id} className="pixel-window home-prize">
              <PixelIcon icon={prizeIcon(prize.iconKey)} size={16} />
              <div>
                <h2>{prize.name}</h2>
                {prize.description && <p>{prize.description}</p>}
                <p>{prize.price} 金幣</p>
                <p className="home-soft">
                  {prize.stock > 0 ? `剩 ${prize.stock} 個` : '已換完'}，每人限 {prize.perPersonLimit} 個
                </p>
                {requiredRankLabel(prize.requiredRank) && (
                  <p className="home-soft">{requiredRankLabel(prize.requiredRank)}</p>
                )}
              </div>
            </section>
          ))}

          <section className="pixel-window">
            <h2>我的兌換紀錄</h2>
            {redemptions.length === 0 && <p>還沒有兌換過獎品。</p>}
            {redemptions.map((redemption) => (
              <div key={redemption.id} className="home-record">
                <p className="home-line">
                  <span>{redemption.prizeName}</span>
                  <span>{redemption.price} 金幣</span>
                </p>
                <p className="home-soft">
                  {new Date(redemption.createdAt).toLocaleString('zh-TW', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </p>
                {redemption.cancelledAt && <p className="home-soft">已取消，金幣已退回</p>}
              </div>
            ))}
          </section>
        </>
      )}
    </AdventurerPage>
  );
}
