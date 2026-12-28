import { useEffect, useState, useCallback } from 'react';
import { API_BASE_URL } from '../context/AuthContext.js';
import type { Quest } from '../types/quest.js';
import { requiredRankLabel } from '../utils/rankLabel.js';
import { AdventurerPage, LoadFailed } from './adventurer/index.js';
import { PixelIcon } from './pixel/PixelIcon.js';

/**
 * Read-only quest notice board.
 * Quests are accepted and claimed at the Guild Terminal (/guild) by scanning
 * the adventurer's credential; progress is updated by the server.
 */
export function AdventurerQuestsView() {
  const [quests, setQuests] = useState<Quest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadQuests = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/quests`);
      if (!res.ok) {
        throw new Error(`任務清單載入失敗 (HTTP ${res.status})`);
      }
      const data: Quest[] = await res.json();
      setQuests(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '連線逾時或網路錯誤，請稍後再試。');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQuests();
  }, [loadQuests]);

  return (
    <AdventurerPage title="任務告示欄">
      <p className="pixel-window">帶冒險者證到公會櫃檯，就能接委託。完成後再回櫃檯領報酬。</p>

      {isLoading ? (
        <p className="pixel-window">載入中</p>
      ) : error ? (
        <LoadFailed message={error} onRetry={loadQuests} />
      ) : quests.length === 0 ? (
        <p className="pixel-window">目前沒有公會委託，請稍後再來看看。</p>
      ) : (
        quests.map((quest) => (
          <section key={quest.id} className="pixel-window">
            <h2>{quest.title}</h2>
            <p>{quest.description}</p>
            {requiredRankLabel(quest.requiredRank) && (
              <p className="home-soft">{requiredRankLabel(quest.requiredRank)}</p>
            )}
            <p className="home-pay">
              {quest.rewardGold > 0 && (
                <span>
                  <PixelIcon icon="🪙" size={8} /> {quest.rewardGold} 金幣
                </span>
              )}
              <span>
                <PixelIcon icon="🎖️" size={8} /> {quest.rewardMerit} 功績
              </span>
              {quest.rewardChest && (
                <span>
                  <PixelIcon icon="🎁" size={8} /> 寶箱
                </span>
              )}
            </p>
          </section>
        ))
      )}
    </AdventurerPage>
  );
}
