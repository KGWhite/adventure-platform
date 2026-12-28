import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import { useChestReveal } from '../../hooks/useChestReveal.js';
import { useRotatingPage } from '../../hooks/useRotatingPage.js';
import type { GameEvent } from '../../types/battle.js';
import type { OpenedChest } from '../../types/chest.js';
import type { AdventurerLevelUpData } from '../../types/progression.js';
import type { AdventurerRankUpData } from '../../types/promotion.js';
import type {
  GuildScanResponse,
  PlayerQuest,
  Quest,
  QuestAbandonedData,
  QuestAcceptedData,
  QuestRewardClaimedData,
} from '../../types/quest.js';
import type { EquipmentChangedData, EquipmentSlot } from '../../types/shop.js';
import { sfx } from '../../utils/audioEffects.js';
import { promotionStep } from '../../utils/promotionStep.js';
import { SLOT_LABELS, itemIcon, itemStatText } from '../../utils/itemIcons.js';
import { questTarget } from '../../utils/questTarget.js';
import { rankLabel, requiredRankLabel } from '../../utils/rankLabel.js';
import { drawCastle, drawChest, drawHero } from '../pixel/art.js';
import { PixelBar } from '../pixel/PixelBar.js';
import { PixelIcon } from '../pixel/PixelIcon.js';
import { PixelScreen } from '../pixel/PixelScreen.js';
import { ChestMoment } from './ChestMoment.js';
import './GuildDisplayView.css';

type DisplayState = 'IDLE' | 'COUNTER' | 'ACCEPTED' | 'REWARD' | 'LEVEL_UP' | 'RANK_UP' | 'CHEST';

const IDLE_AFTER_MS = 60_000;
const SHOWCASE_MS = 6_000;
// What fits on a 16:9 screen
const BOARD_PAGE_SIZE = 6;
const OFFERS_PAGE_SIZE = 4;
const SLOTS: EquipmentSlot[] = ['WEAPON', 'ARMOR'];

interface QuestProgressData {
  playerQuestId: string;
  playerId: string;
  progress: number;
  targetCount: number;
}

function Rewards({
  gold,
  merit,
  chest = false,
  showNoGold = false,
}: {
  gold: number;
  merit: number;
  chest?: boolean;
  showNoGold?: boolean;
}) {
  return (
    <div className="px-row px-gold">
      {(gold > 0 || showNoGold) && (
        <span className="px-value">
          <PixelIcon icon="🪙" size={10} /> {gold} 金幣
        </span>
      )}
      <span className="px-value">
        <PixelIcon icon="🎖️" size={10} /> {merit} 功績
      </span>
      {chest && (
        <span className="px-value">
          <PixelIcon icon="🎁" size={10} /> 寶箱
        </span>
      )}
    </div>
  );
}

const TITLES: Record<DisplayState, string> = {
  IDLE: '公會委託告示板',
  COUNTER: '冒險者公會',
  ACCEPTED: '接到委託！',
  REWARD: '委託完成！',
  LEVEL_UP: '升級了！',
  RANK_UP: '階級晉升！',
  CHEST: '打開寶箱！',
};

// Guild hall big screen: the quest board while idle; once the counter scans
// a card it mirrors the counter view (status, equipment, quests) and plays
// quest acceptance, reward, level-up and rank-up moments.
export function GuildDisplayView({ nodeId }: { nodeId?: string } = {}) {
  const displayIdMatch = window.location.pathname.match(/^\/display\/([^/]+)/);
  const displayId = nodeId ?? (displayIdMatch ? displayIdMatch[1] : 'guild-01');

  const [quests, setQuests] = useState<Quest[]>([]);
  const [displayState, setDisplayStateValue] = useState<DisplayState>('IDLE');
  // Events can arrive back to back (reward, then level-up) before a re-render
  const displayStateRef = useRef<DisplayState>('IDLE');
  const setDisplayState = (state: DisplayState) => {
    displayStateRef.current = state;
    setDisplayStateValue(state);
  };
  // The counter view as the guild phone shows it
  const [view, setViewValue] = useState<GuildScanResponse | null>(null);
  const viewRef = useRef<GuildScanResponse | null>(null);
  const setView = (next: GuildScanResponse | null) => {
    viewRef.current = next;
    setViewValue(next);
  };
  const [accepted, setAccepted] = useState<QuestAcceptedData | null>(null);
  const [reward, setReward] = useState<QuestRewardClaimedData | null>(null);
  const [levelUp, setLevelUp] = useState<AdventurerLevelUpData | null>(null);
  const [rankUp, setRankUp] = useState<AdventurerRankUpData | null>(null);
  const [chest, setChest] = useState<OpenedChest | null>(null);
  const chestRevealed = useChestReveal(chest);
  const [audioEnabled, setAudioEnabled] = useState(true);

  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showcaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Celebrations that arrive while another one is on screen play right after it
  const pendingMomentsRef = useRef<(() => void)[]>([]);

  const loadQuests = useCallback(() => {
    fetch('/api/v1/quests')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: Quest[]) => setQuests(data.filter((quest) => quest.enabled)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadQuests();
  }, [loadQuests]);

  useEffect(() => {
    sfx.enabled = audioEnabled;
  }, [audioEnabled]);

  useEffect(
    () => () => {
      [idleTimerRef, showcaseTimerRef].forEach((ref) => {
        if (ref.current) clearTimeout(ref.current);
      });
    },
    [],
  );

  const backToIdle = () => {
    [idleTimerRef, showcaseTimerRef].forEach((ref) => {
      if (ref.current) clearTimeout(ref.current);
    });
    pendingMomentsRef.current = [];
    setDisplayState('IDLE');
    setView(null);
  };

  const scheduleIdle = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(backToIdle, IDLE_AFTER_MS);
  };

  const showcase = (state: DisplayState) => {
    setDisplayState(state);
    if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
    showcaseTimerRef.current = setTimeout(() => {
      const next = pendingMomentsRef.current.shift();
      if (next) {
        next();
      } else {
        setDisplayState(viewRef.current ? 'COUNTER' : 'IDLE');
      }
    }, SHOWCASE_MS);
    scheduleIdle();
  };

  const celebrate = (moment: () => void) => {
    if (['REWARD', 'LEVEL_UP', 'RANK_UP', 'CHEST'].includes(displayStateRef.current)) {
      pendingMomentsRef.current.push(moment);
    } else {
      moment();
    }
  };

  // Applies a change to the mirrored counter view of the given adventurer
  const updateView = (playerId: string, change: (current: GuildScanResponse) => GuildScanResponse) => {
    const current = viewRef.current;
    if (current && current.player.id === playerId) setView(change(current));
  };

  const updateActiveQuest = (data: QuestProgressData, status: PlayerQuest['status']) =>
    updateView(data.playerId, (current) =>
      current.activeQuest && current.activeQuest.id === data.playerQuestId
        ? { ...current, activeQuest: { ...current.activeQuest, progress: data.progress, status } }
        : current,
    );

  const handleGameEvent = (event: GameEvent) => {
    switch (event.type) {
      case 'guild.scanned': {
        const data = event.data as GuildScanResponse;
        // The counter rescans to refresh; only greet a new adventurer
        if (data.player.id !== viewRef.current?.player.id || displayStateRef.current === 'IDLE') {
          if (showcaseTimerRef.current) clearTimeout(showcaseTimerRef.current);
          pendingMomentsRef.current = [];
          setDisplayState('COUNTER');
          sfx.playScan();
        }
        setView(data);
        scheduleIdle();
        break;
      }

      case 'quest.accepted': {
        const data = event.data as QuestAcceptedData;
        updateView(data.playerId, (current) => ({
          ...current,
          activeQuest: {
            id: data.playerQuestId,
            playerId: data.playerId,
            questId: data.questId,
            quest: current.availableQuests.find((quest) => quest.id === data.questId),
            progress: 0,
            targetCount: data.targetCount,
            status: 'accepted',
            acceptedAt: event.timestamp,
            completedAt: null,
            claimedAt: null,
          },
        }));
        setAccepted(data);
        sfx.playScan();
        showcase('ACCEPTED');
        break;
      }

      case 'quest.progress_updated': {
        updateActiveQuest(event.data as QuestProgressData, 'accepted');
        break;
      }

      case 'quest.completed': {
        updateActiveQuest(event.data as QuestProgressData, 'completed');
        break;
      }

      case 'quest.abandoned': {
        const data = event.data as QuestAbandonedData;
        updateView(data.playerId, (current) =>
          current.activeQuest?.id === data.playerQuestId ? { ...current, activeQuest: null } : current,
        );
        scheduleIdle();
        break;
      }

      case 'quest.reward_claimed': {
        const data = event.data as QuestRewardClaimedData;
        updateView(data.playerId, (current) => ({
          ...current,
          player: {
            ...current.player,
            gold: current.player.gold + data.rewardGold,
            merit: current.player.merit + data.rewardMerit,
          },
          activeQuest: current.activeQuest ? { ...current.activeQuest, status: 'claimed' } : null,
        }));
        setReward(data);
        sfx.playVictory();
        showcase('REWARD');
        break;
      }

      case 'adventurer.level_up': {
        const data = event.data as AdventurerLevelUpData;
        updateView(data.playerId, (current) => ({
          ...current,
          player: { ...current.player, level: data.toLevel },
        }));
        celebrate(() => {
          setLevelUp(data);
          sfx.playVictory();
          showcase('LEVEL_UP');
        });
        break;
      }

      case 'adventurer.rank_up': {
        const data = event.data as AdventurerRankUpData;
        updateView(data.playerId, (current) => ({
          ...current,
          player: { ...current.player, rank: data.toRank.name },
          promotion: data.promotion,
        }));
        celebrate(() => {
          setRankUp(data);
          sfx.playVictory();
          showcase('RANK_UP');
        });
        break;
      }

      case 'chest.opened': {
        const data = event.data as OpenedChest;
        updateView(data.playerId, (current) => ({
          ...current,
          chestIds: current.chestIds.filter((id) => id !== data.chestId),
        }));
        celebrate(() => {
          setChest(data);
          showcase('CHEST');
        });
        break;
      }

      case 'equipment.changed': {
        const data = event.data as EquipmentChangedData;
        updateView(data.playerId, (current) => {
          if (!current.inventory) return current;
          const entry = data.equippedItem
            ? (current.inventory.items.find((owned) => owned.item.id === data.equippedItem?.id) ?? null)
            : null;
          return {
            ...current,
            inventory: {
              ...current.inventory,
              equipment: { ...current.inventory.equipment, [data.slot]: entry },
              attack: data.attack,
              defense: data.defense,
            },
          };
        });
        scheduleIdle();
        break;
      }

      case 'quests.changed': {
        loadQuests();
        break;
      }

      // Changes made while disconnected were missed
      case 'screen.snapshot': {
        backToIdle();
        loadQuests();
        break;
      }

      case 'station.cleared': {
        backToIdle();
        break;
      }
    }
  };

  const { connected } = useGameEvents(displayId, handleGameEvent);

  const adventurer = view?.player;
  const activeQuest = view?.activeQuest ?? null;
  const board = useRotatingPage(quests, BOARD_PAGE_SIZE);
  // Finished quests go last
  const offers = useRotatingPage(
    [...(view?.availableQuests ?? [])].sort((a, b) => Number(a.limitReached) - Number(b.limitReached)),
    OFFERS_PAGE_SIZE,
  );
  const nextRank = view?.promotion?.nextRank ?? null;
  const step = view?.promotion && adventurer ? promotionStep(view.promotion, adventurer.merit) : null;

  const rankCode = (view?.promotion?.rank.code ?? adventurer?.rank ?? 'F').replace(/^Rank /, '');
  const isMoment = !['IDLE', 'COUNTER'].includes(displayState);

  return (
    <PixelScreen
      title={TITLES[displayState]}
      hint={
        displayState === 'IDLE'
          ? `想接委託，請把冒險者卡交給公會櫃檯。${board.pageLabel ?? ''}`
          : null
      }
      connected={connected}
      audio={{ enabled: audioEnabled, onToggle: () => setAudioEnabled(!audioEnabled) }}
      draw={(g, { width, ground }) => {
        if (displayState === 'CHEST') {
          drawChest(g, Math.max(40, Math.round(width / 2) - 180), ground, chestRevealed, 5);
        } else if (isMoment) drawHero(g, Math.max(40, Math.round(width / 2) - 180), ground, rankCode, 0, 4);
        else drawCastle(g, width - 96, ground);
      }}
    >
      {displayState === 'IDLE' && (
        <div className="guild-board">
          {quests.length === 0 && <p className="pixel-window">目前沒有招募中的委託</p>}
          {board.pageItems.map((quest) => (
            <section key={quest.id} className="pixel-window px-stack">
              <h2 className="px-gold">{quest.title}</h2>
              <p className="px-6">{quest.description}</p>
              {requiredRankLabel(quest.requiredRank) && (
                <p className="px-6 px-soft">{requiredRankLabel(quest.requiredRank)}</p>
              )}
              <Rewards gold={quest.rewardGold} merit={quest.rewardMerit} chest={quest.rewardChest} />
            </section>
          ))}
        </div>
      )}

      {displayState === 'COUNTER' && view && adventurer && (
        <div className="guild-counter px-columns">
          <section className="pixel-window px-stack">
            <div className="px-row apart">
              <span className="px-12">{adventurer.name}</span>
              <span className="px-gold">
                {rankLabel(adventurer.rank)} Lv{adventurer.level}
              </span>
            </div>
            <div>
              <div className="px-row apart">
                <span>HP</span>
                <span>
                  {adventurer.hp} / {adventurer.maxHp}
                </span>
              </div>
              <PixelBar value={adventurer.hp} max={adventurer.maxHp} tone="life" />
            </div>
            <Rewards gold={adventurer.gold} merit={adventurer.merit} showNoGold />
            {view.chestIds.length > 0 && <p className="px-gold">有 {view.chestIds.length} 個寶箱可以打開！</p>}
            {nextRank && (
              <p>
                {step === 'EARN_MERIT'
                  ? `再 ${nextRank.promotionThreshold - adventurer.merit} 功績升 ${rankLabel(nextRank.name)}`
                  : step === 'TAKE_EXAM'
                    ? `可以挑戰 ${rankLabel(nextRank.name)}晉升考核了！`
                    : `可以晉升 ${rankLabel(nextRank.name)}了！`}
              </p>
            )}
            {view.inventory && (
              <div className="guild-equipment">
                {SLOTS.map((slot) => {
                  const entry = view.inventory?.equipment[slot] ?? null;
                  return (
                    <div key={slot} className="px-row">
                      {entry && <PixelIcon icon={itemIcon(entry.item.iconKey, slot)} size={16} />}
                      {entry ? (
                        <div>
                          {entry.item.name}
                          <div className="px-6 px-soft">{itemStatText(entry.item)}</div>
                        </div>
                      ) : (
                        <span className="px-soft">還沒有{SLOT_LABELS[slot]}</span>
                      )}
                    </div>
                  );
                })}
                <p className="px-6 px-soft">
                  合計 攻擊 {view.inventory.attack} 防禦 {view.inventory.defense}
                </p>
              </div>
            )}
          </section>

          {activeQuest ? (
            <section className="pixel-window px-stack">
              <h2 className="px-gold">
                {
                  { accepted: '進行中的委託', completed: '委託完成！', claimed: '已領取報酬' }[
                    activeQuest.status
                  ]
                }
              </h2>
              <p className="px-12">{activeQuest.quest?.title ?? '公會委託'}</p>
              {activeQuest.status !== 'claimed' && (
                <>
                  {activeQuest.quest && <p>目標：{questTarget(activeQuest.quest)}</p>}
                  {activeQuest.quest?.objectiveType === 'staff_confirm' ? (
                    <p>{activeQuest.quest.description}</p>
                  ) : (
                    <div>
                      <div className="px-row apart">
                        <span>進度</span>
                        <span>
                          {activeQuest.progress} / {activeQuest.targetCount}
                        </span>
                      </div>
                      <PixelBar value={activeQuest.progress} max={activeQuest.targetCount} />
                    </div>
                  )}
                  <Rewards
                    gold={activeQuest.quest?.rewardGold ?? 0}
                    merit={activeQuest.quest?.rewardMerit ?? 0}
                    chest={activeQuest.quest?.rewardChest}
                  />
                </>
              )}
              {activeQuest.status === 'completed' && <p>報酬領取中，請稍候</p>}
            </section>
          ) : (
            <section className="pixel-window px-stack">
              <div className="px-row apart">
                <h2 className="px-gold">可以接的委託</h2>
                {offers.pageLabel && <span className="px-6 px-soft">{offers.pageLabel}</span>}
              </div>
              {view.availableQuests.length === 0 && <p>目前沒有招募中的委託</p>}
              {offers.pageItems.map((quest) => (
                <div key={quest.id} className="guild-quest">
                  <p>{quest.title}</p>
                  <p className="px-6 px-soft">
                    {quest.limitReached ? '你已經完成了' : `目標：${questTarget(quest)}`}
                    {quest.requiredRank &&
                      quest.requiredRank.order > (view.promotion?.rank.order ?? 0) &&
                      `，${requiredRankLabel(quest.requiredRank)}`}
                  </p>
                  <Rewards gold={quest.rewardGold} merit={quest.rewardMerit} chest={quest.rewardChest} />
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {displayState === 'ACCEPTED' && accepted && (
        <div className="pixel-window px-moment">
          <PixelIcon icon="📜" size={32} />
          <p className="px-12">{accepted.questTitle ?? '公會委託'}</p>
          <p>{adventurer?.name ?? accepted.playerName}，出發吧！</p>
        </div>
      )}

      {displayState === 'REWARD' && reward && (
        <div className="pixel-window px-moment">
          <PixelIcon icon="🎁" size={32} />
          <p>{adventurer?.name} 完成了公會委託</p>
          {reward.rewardGold > 0 && <p className="px-12 px-gold">+{reward.rewardGold} 金幣</p>}
          <p className="px-12 px-gold">+{reward.rewardMerit} 功績</p>
          {reward.rewardChest && <p className="px-12">還有一個寶箱！</p>}
        </div>
      )}

      {displayState === 'LEVEL_UP' && levelUp && (
        <div className="pixel-window px-moment">
          <p>{levelUp.playerName}</p>
          <p className="px-24 px-gold">Lv{levelUp.toLevel}</p>
          {levelUp.unlockedSkills.map((skill) => (
            <p key={skill.id}>學會了 {skill.name}！</p>
          ))}
        </div>
      )}

      {displayState === 'CHEST' && chest && <ChestMoment chest={chest} revealed={chestRevealed} />}

      {displayState === 'RANK_UP' && rankUp && (
        <div className="pixel-window px-moment">
          <PixelIcon icon="🎖️" size={32} />
          <p className="px-24 px-gold">{rankLabel(rankUp.toRank.name)}</p>
          <p>恭喜 {rankUp.playerName}！</p>
          {rankUp.unlockedItems.length > 0 && (
            <p>商店多了：{rankUp.unlockedItems.map((item) => item.name).join('、')}</p>
          )}
        </div>
      )}
    </PixelScreen>
  );
}
