import { useEffect, useRef, useState } from 'react';
import { useGameEvents } from '../../hooks/useGameEvents.js';
import { useChestReveal } from '../../hooks/useChestReveal.js';
import { useLevelGuide } from '../../hooks/useLevelGuide.js';
import type {
  ActionCardKind,
  BattleExam,
  BattleReward,
  BattleTraining,
  CardScannedData,
  GameEvent,
  ScreenSnapshotData,
  SkillCastData,
  SkillFizzledData,
  TrainingSettings,
} from '../../types/battle.js';
import type { OpenedChest } from '../../types/chest.js';
import type { AdventurerLevelUpData } from '../../types/progression.js';
import { sfx } from '../../utils/audioEffects.js';
import { SKILL_CARD_ICONS } from '../../utils/skillCards.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { drawChest, drawDummy, drawEnemy, drawExaminer, drawHero } from '../pixel/art.js';
import { PixelBar } from '../pixel/PixelBar.js';
import { PixelIcon } from '../pixel/PixelIcon.js';
import { PixelScreen } from '../pixel/PixelScreen.js';
import { ChestMoment } from './ChestMoment.js';
import './BossDisplayView.css';

type DisplayState = 'IDLE' | 'SCANNED' | 'BATTLE' | 'VICTORY' | 'DEFEAT' | 'TRAINED' | 'CHEST';

type CardEffect =
  | { id: number; kind: 'cast'; data: SkillCastData }
  | { id: number; kind: 'fizzle'; data: SkillFizzledData };

// The server names the boss and its medal in English
const NAMES: Record<string, string> = {
  'Black Knight': '黑騎士',
  'Black Knight Medal': '黑騎士勳章',
};

const TITLES: Record<DisplayState, string> = {
  IDLE: '黑騎士',
  SCANNED: '挑戰者登場！',
  BATTLE: '戰鬥中',
  VICTORY: '勝利！',
  DEFEAT: '挑戰失敗',
  TRAINED: '練功完成！',
  CHEST: '打開寶箱！',
};

const TRAINING_TITLES: Partial<Record<DisplayState, string>> = {
  IDLE: '練功場',
  SCANNED: '準備練功！',
  BATTLE: '練功中',
};

const CAST_EFFECT_MS = 2000;
const FIZZLE_EFFECT_MS = 1000;

interface ChallengerData {
  id: string;
  name: string;
  rank: string;
  level: number;
  hp: number;
  maxHp: number;
  gold: number;
  merit: number;
}

interface BattleDisplayData {
  battleId: string;
  playerName: string;
  /** Known when the screen joined a running battle; otherwise the challenger has it */
  playerRank?: string | null;
  playerHp: number;
  playerMaxHp: number;
  bossId: string;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  lastPlayerDamage: number | null;
  lastBossDamage: number | null;
  turnCount: number;
  /** Set when this is a promotion exam */
  exam: BattleExam | null;
  /** Set when this is training at the dummy */
  training: BattleTraining | null;
}

// The boss station's screen, and the training ground's with a dummy as opponent.
// nodeId is set when the follow-mode /display shows this screen
// In a maze it shows battles and chests, and onIdle leads back to the map
export function BossDisplayView({ nodeId, onIdle }: { nodeId?: string; onIdle?: () => void } = {}) {
  // Extract displayId from URL, e.g. /display/boss-01 -> boss-01
  const path = window.location.pathname;
  const displayIdMatch = path.match(/^\/display\/([^/]+)/);
  const displayId = nodeId ?? (displayIdMatch ? displayIdMatch[1] : 'boss-01');

  const isTraining = displayId.startsWith('training');
  const inMaze = onIdle !== undefined;

  const [displayState, setDisplayState] = useState<DisplayState>('IDLE');
  // Shown while idle so challengers know the boss and the card combos
  const [bossStats, setBossStats] = useState<{ maxHp: number; attackPower: number } | null>(null);
  const [trainingSettings, setTrainingSettings] = useState<TrainingSettings | null>(null);
  const guide = useLevelGuide();
  const [challenger, setChallenger] = useState<ChallengerData | null>(null);
  const [battleData, setBattleData] = useState<BattleDisplayData | null>(null);
  const [rewards, setRewards] = useState<(Pick<BattleReward, 'gold' | 'merit' | 'item'> & { chest: boolean }) | null>(
    null,
  );
  // False after beating a maze enemy that no longer pays
  const [rewarded, setRewarded] = useState(true);
  const [chest, setChest] = useState<OpenedChest | null>(null);
  const chestRevealed = useChestReveal(chest);
  const [feedMessages, setFeedMessages] = useState<string[]>([]);
  const [isShaking, setIsShaking] = useState(false);
  const [resetCountdown, setResetCountdown] = useState<number | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [cardSlot, setCardSlot] = useState<ActionCardKind[]>([]);
  const [combo, setCombo] = useState<{ deadline: string; remainingMs: number } | null>(null);
  const [levelUp, setLevelUp] = useState<AdventurerLevelUpData | null>(null);
  const [currentEffect, setCurrentEffect] = useState<CardEffect | null>(null);
  const effectQueueRef = useRef<CardEffect[]>([]);
  const effectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const addFeed = (msg: string) => {
    setFeedMessages((prev) => [msg, ...prev.slice(0, 4)]);
  };

  const triggerShake = () => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);
  };

  // Also when a new challenger or a rematch comes before the countdown ends
  const stopResetTimer = () => {
    if (resetTimerRef.current) clearInterval(resetTimerRef.current);
    setResetCountdown(null);
  };

  const startResetTimer = (seconds = 8) => {
    stopResetTimer();
    setResetCountdown(seconds);

    let remaining = seconds;
    const interval = setInterval(() => {
      remaining -= 1;
      setResetCountdown(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        resetToIdle();
        onIdle?.();
      }
    }, 1000);

    resetTimerRef.current = interval as any;
  };

  const showCards = (cards: ActionCardKind[], comboDeadline: string | null) => {
    setCardSlot(cards);
    setCombo(
      comboDeadline
        ? { deadline: comboDeadline, remainingMs: Math.max(0, new Date(comboDeadline).getTime() - Date.now()) }
        : null,
    );
  };

  const clearCards = () => {
    setCardSlot([]);
    setCombo(null);
  };

  // Play queued skill / fizzle effects one at a time
  const playNextEffect = () => {
    const next = effectQueueRef.current.shift() ?? null;
    setCurrentEffect(next);
    effectTimerRef.current = next
      ? setTimeout(playNextEffect, next.kind === 'cast' ? CAST_EFFECT_MS : FIZZLE_EFFECT_MS)
      : null;
  };

  const enqueueEffect = (effect: Omit<CardEffect, 'id'>) => {
    effectQueueRef.current.push({ ...effect, id: Date.now() + Math.random() } as CardEffect);
    if (!effectTimerRef.current) playNextEffect();
  };

  useEffect(
    () => () => {
      if (effectTimerRef.current) clearTimeout(effectTimerRef.current);
    },
    [],
  );

  // Shows a running battle as it stands, without sound or animation
  const showBattle = (battle: NonNullable<ScreenSnapshotData['battle']>) => {
    setBattleData({
      battleId: battle.battleId,
      playerName: battle.player.name,
      playerRank: battle.player.rank,
      playerHp: battle.player.hp,
      playerMaxHp: battle.player.maxHp,
      bossId: battle.boss.id,
      bossName: battle.boss.name,
      bossHp: battle.boss.hp,
      bossMaxHp: battle.boss.maxHp,
      lastPlayerDamage: null,
      lastBossDamage: null,
      turnCount: battle.turnNumber,
      exam: battle.exam,
      training: battle.training,
    });
    showCards(battle.castSlot, battle.comboDeadline);
    setDisplayState('BATTLE');
  };

  const resetToIdle = () => {
    clearCards();
    stopResetTimer();
    setDisplayState('IDLE');
    setChallenger(null);
    setBattleData(null);
    setRewards(null);
    setLevelUp(null);
    setChest(null);
    setFeedMessages([]);
  };

  const exam = battleData?.exam ?? null;
  const examRank = exam && rankLabel(exam.rank.name);
  const training = battleData?.training ?? null;
  const bossName =
    NAMES[battleData?.bossName ?? ''] ?? battleData?.bossName ?? (isTraining ? '木人' : '黑騎士');

  const handleGameEvent = (event: GameEvent) => {
    switch (event.type) {
      case 'screen.snapshot': {
        const { battle } = event.data as ScreenSnapshotData;
        effectQueueRef.current = [];
        if (effectTimerRef.current) clearTimeout(effectTimerRef.current);
        playNextEffect();
        resetToIdle();
        if (battle) showBattle(battle);
        break;
      }

      case 'player.scanned': {
        const p = event.data.player;
        stopResetTimer();
        setBattleData(null);
        setRewards(null);
        setLevelUp(null);
        setChallenger(p);
        setDisplayState('SCANNED');
        addFeed(`${p.name} 走進了${isTraining ? '練功場' : ' Boss 之間'}`);
        if (audioEnabled) sfx.playScan();
        break;
      }

      case 'battle.started': {
        const d = event.data;
        stopResetTimer();
        setBattleData({
          battleId: d.battleId,
          playerName: d.player.name,
          playerHp: d.player.hp,
          playerMaxHp: d.player.maxHp,
          bossId: d.boss.id,
          bossName: d.boss.name,
          bossHp: d.boss.hp,
          bossMaxHp: d.boss.maxHp,
          lastPlayerDamage: null,
          lastBossDamage: null,
          turnCount: 0,
          exam: d.exam,
          training: d.training,
        });
        setDisplayState('BATTLE');
        addFeed(d.training ? '練功開始' : `${NAMES[d.boss.name] ?? d.boss.name}出現了！`);
        // A run can follow the last one before its countdown ends
        setRewards(null);
        setLevelUp(null);
        if (audioEnabled) sfx.playHit();
        break;
      }

      case 'battle.attack': {
        triggerShake();
        if (audioEnabled) sfx.playHit();
        break;
      }

      case 'battle.damage': {
        const dmg = event.data;
        triggerShake();
        if (audioEnabled) sfx.playHit();

        setBattleData((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            playerHp: dmg.playerHp,
            bossHp: dmg.bossHp,
            lastPlayerDamage: dmg.playerDamageDealt,
            lastBossDamage: dmg.bossDamageDealt,
            turnCount: dmg.turnNumber,
            exam: dmg.exam,
            training: dmg.training,
          };
        });

        if (dmg.playerDamageDealt > 0) {
          addFeed(`${battleData?.playerName || '冒險者'}的攻擊！造成 ${dmg.playerDamageDealt} 點傷害`);
        }
        if (dmg.bossDamageDealt > 0) {
          addFeed(`${bossName}反擊！造成 ${dmg.bossDamageDealt} 點傷害`);
        }
        break;
      }

      case 'card.scanned': {
        const d = event.data as CardScannedData;
        showCards(d.castSlot, d.comboDeadline);
        if (audioEnabled) sfx.playScan();
        break;
      }

      case 'skill.cast': {
        const d = event.data as SkillCastData;
        clearCards();
        enqueueEffect({ kind: 'cast', data: d });
        const effect = d.heal > 0 ? `恢復 ${d.heal} HP` : `造成 ${d.damage} 點傷害`;
        addFeed(`${battleData?.playerName || '冒險者'}使出${d.skillName}，${effect}！`);
        if (audioEnabled && d.heal > 0) sfx.playVictory();
        break;
      }

      case 'skill.fizzled': {
        clearCards();
        enqueueEffect({ kind: 'fizzle', data: event.data as SkillFizzledData });
        addFeed(
          event.data.cards.length > 1 ? '魔法失控！兩張一樣的元素互相抵消了' : '元素消散了，請再刷一次卡',
        );
        if (audioEnabled) sfx.playDefeat();
        break;
      }

      // Staff gave up an unfinished battle
      case 'station.cleared': {
        resetToIdle();
        break;
      }

      case 'battle.victory': {
        clearCards();
        setRewarded(event.data.rewarded);
        setDisplayState('VICTORY');
        addFeed(`${bossName}被打倒了！`);
        if (audioEnabled) sfx.playVictory();
        startResetTimer(9);
        break;
      }

      case 'training.completed': {
        clearCards();
        setDisplayState('TRAINED');
        if (audioEnabled) sfx.playVictory();
        startResetTimer(9);
        break;
      }

      case 'reward.received': {
        const r = event.data;
        setRewards({
          gold: r.gold,
          merit: r.merit,
          item: r.item,
          chest: r.chest,
        });
        addFeed(`獲得 ${r.gold} 金幣和 ${r.merit} 功績`);
        break;
      }

      // Staff may open it at once or after this screen went back to idle
      case 'chest.opened': {
        setChest(event.data as OpenedChest);
        setDisplayState('CHEST');
        startResetTimer(10);
        break;
      }

      case 'adventurer.level_up': {
        const d = event.data as AdventurerLevelUpData;
        setLevelUp(d);
        addFeed(`${d.playerName} 升到 Lv${d.toLevel}！`);
        break;
      }

      case 'battle.defeat': {
        clearCards();
        setDisplayState('DEFEAT');
        addFeed('冒險者倒下了');
        if (audioEnabled) sfx.playDefeat();
        startResetTimer(8);
        break;
      }
    }
  };

  const { connected } = useGameEvents(displayId, handleGameEvent);

  // Again on every return to idle, so changed rules show up
  const isIdle = displayState === 'IDLE';
  useEffect(() => {
    if (!isTraining || !isIdle) return;
    fetch('/api/v1/training/settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((settings: TrainingSettings | null) => settings && setTrainingSettings(settings))
      .catch(() => {});
  }, [isTraining, isIdle]);

  useEffect(() => {
    if (isTraining || inMaze) return;
    fetch(`/api/v1/bosses/${encodeURIComponent(displayId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((boss: { maxHp: number; attackPower: number } | null) => boss && setBossStats(boss))
      .catch(() => {});
  }, [displayId, isTraining, inMaze]);

  useEffect(() => {
    sfx.enabled = audioEnabled;
  }, [audioEnabled]);

  const heroRank = (challenger?.rank ?? battleData?.playerRank ?? 'F').replace(/^Rank /, '');
  const limit = exam ?? training;
  const isBattle = displayState === 'BATTLE' && battleData !== null;
  const outcome = ['VICTORY', 'DEFEAT', 'TRAINED', 'CHEST'].includes(displayState);

  const outOfTurns = exam?.turnsLeft === 0 && (battleData?.playerHp ?? 0) > 0;
  const examTitles: Partial<Record<DisplayState, string>> = {
    BATTLE: `${examRank}考核`,
    VICTORY: '考核通過！',
    DEFEAT: '再挑戰一次！',
  };
  const title =
    (isTraining ? TRAINING_TITLES : exam ? examTitles : {})[displayState] ?? TITLES[displayState];

  const hint =
    outcome && resetCountdown !== null
      ? `${resetCountdown} 秒後${inMaze ? '回到地圖' : '開放下一位挑戰者'}`
      : displayState === 'IDLE'
        ? isTraining
          ? '想練習技能嗎？請向工作人員出示你的冒險者卡。'
          : '準備好了嗎？請向守門人出示你的冒險者卡。'
        : displayState === 'SCANNED'
          ? isTraining
            ? '木人已經準備好了，它不會反擊，放心出招！'
            : '黑騎士正在準備，請稍候。'
          : feedMessages.slice(0, 2).reverse().join('。');

  const levelUpLines = levelUp && (
    <>
      <p className="px-12 px-gold">升到 Lv{levelUp.toLevel}！</p>
      {levelUp.unlockedSkills.map((skill) => (
        <p key={skill.id}>學會了 {skill.name}！</p>
      ))}
    </>
  );

  return (
    <PixelScreen
      title={title}
      hint={<span aria-live="polite">{hint}</span>}
      connected={connected}
      audio={{ enabled: audioEnabled, onToggle: () => setAudioEnabled(!audioEnabled) }}
      sunset={!isTraining && !['VICTORY', 'CHEST'].includes(displayState)}
      className={isShaking ? 'boss-shake' : ''}
      draw={(g, { width, ground }) => {
        const left = Math.round(width / 4);
        const side = Math.max(40, Math.round(width / 2) - 180);
        const drawOpponent = (x: number, scale: number) =>
          isTraining
            ? drawDummy(g, x, ground, scale)
            : drawEnemy(g, battleData?.bossId ?? null, x, ground, scale);
        if (displayState === 'IDLE') drawOpponent(left, ground > 200 ? 7 : 5);
        if (displayState === 'SCANNED') drawHero(g, side, ground, heroRank, 0, 4);
        if (isBattle) {
          drawHero(g, left, ground, heroRank, 0, 5);
          if (exam) drawExaminer(g, width - left, ground, exam.rank.code, 5);
          else drawOpponent(width - left, 5);
        }
        if (displayState === 'CHEST') drawChest(g, side, ground, chestRevealed, 5);
        if (displayState === 'VICTORY' || displayState === 'TRAINED') drawHero(g, side, ground, heroRank, 0, 4);
        if (displayState === 'DEFEAT') {
          if (exam) drawExaminer(g, side, ground, exam.rank.code, 4);
          else drawOpponent(side, 4);
        }
      }}
    >
      {displayState === 'IDLE' && (
        <div className="boss-idle px-columns">
          {bossStats && (
            <p className="pixel-window boss-stats px-row">
              <span className="px-value">
                <PixelIcon icon="❤️" size={10} /> HP {bossStats.maxHp}
              </span>
              <span className="px-value">
                <PixelIcon icon="⚔️" size={10} /> 攻擊 {bossStats.attackPower}
              </span>
            </p>
          )}
          {trainingSettings && (
            <div className="pixel-window boss-stats px-stack">
              <p>每次 {trainingSettings.turnLimit} 回合，木人不會反擊</p>
              {trainingSettings.paidRunsPerDay > 0 && (
                <>
                  <p className="px-gold">
                    完成得 {trainingSettings.rewardGold} 金幣、{trainingSettings.rewardMerit} 功績
                  </p>
                  <p>每天前 {trainingSettings.paidRunsPerDay} 次有獎勵</p>
                </>
              )}
            </div>
          )}
          {guide && (
            <aside className="pixel-window boss-guide px-stack">
              <h2 className="px-gold">行動卡技能</h2>
              {guide.skills.map((skill) => (
                <div key={skill.id} className="boss-skill">
                  <span className="px-value">
                    {skill.cards.map((card, i) => (
                      <PixelIcon key={i} icon={SKILL_CARD_ICONS[card]} size={14} />
                    ))}
                  </span>
                  <span>{skill.name}</span>
                  <span className="px-soft">Lv{skill.requiredLevel}</span>
                </div>
              ))}
              <p className="px-6 px-soft">
                <PixelIcon icon={SKILL_CARD_ICONS.ELEMENT} size={8} /> 是任何一張元素卡。6
                秒內再刷一張卡，就能組合技能。
              </p>
            </aside>
          )}
        </div>
      )}

      {displayState === 'SCANNED' && challenger && (
        <div className="pixel-window px-moment">
          <p className="px-18">{challenger.name}</p>
          <p className="px-gold">
            {rankLabel(challenger.rank)} Lv{challenger.level}
          </p>
          <p>
            HP {challenger.hp} / {challenger.maxHp}
          </p>
          <p>
            {challenger.gold} 金幣 {challenger.merit} 功績
          </p>
        </div>
      )}

      {isBattle && (
        <>
          <div className="boss-fighters">
            <section className="pixel-window">
              <p>{battleData.playerName}</p>
              <PixelBar value={battleData.playerHp} max={battleData.playerMaxHp} tone="life" />
              <p>
                HP {Math.max(0, battleData.playerHp)} / {battleData.playerMaxHp}
              </p>
            </section>
            <section className="pixel-window">
              <p>{bossName}</p>
              {training ? (
                <>
                  <p>總傷害 {training.totalDamage}</p>
                  <p>最高一擊 {training.bestHit}</p>
                </>
              ) : (
                <>
                  <PixelBar value={battleData.bossHp} max={battleData.bossMaxHp} tone="life" />
                  <p>
                    HP {Math.max(0, battleData.bossHp)} / {battleData.bossMaxHp}
                  </p>
                </>
              )}
            </section>
          </div>

          {Boolean(battleData.lastBossDamage) && (
            <span key={`hero-${battleData.turnCount}`} className="boss-damage on-hero px-24">
              {battleData.lastBossDamage}
            </span>
          )}
          {Boolean(battleData.lastPlayerDamage) && (
            <span key={`boss-${battleData.turnCount}`} className="boss-damage on-boss px-24">
              {battleData.lastPlayerDamage}
            </span>
          )}

          <div className="boss-cards">
            <p>{limit ? `剩下 ${limit.turnsLeft} 回合` : `第 ${battleData.turnCount} 回合`}</p>
            <div className="px-value">
              {[0, 1].map((index) => {
                const card = cardSlot[index];
                return (
                  <div
                    key={card ? `${index}-${card}-${combo?.deadline ?? 'resolved'}` : `empty-${index}`}
                    className={`boss-card pixel-window ${card ? 'filled' : ''}`}
                  >
                    {card && <PixelIcon icon={SKILL_CARD_ICONS[card]} size={24} />}
                  </div>
                );
              })}
            </div>
            {combo && (
              <div className="boss-combo" key={combo.deadline}>
                <div className="pixel-bar">
                  <div style={{ animationDuration: `${combo.remainingMs}ms` }} />
                </div>
                <p>快刷第二張卡！</p>
              </div>
            )}
          </div>
        </>
      )}

      {currentEffect && (
        <div key={currentEffect.id} className="boss-effect pixel-window px-moment">
          {currentEffect.kind === 'cast' ? (
            <>
              <span className="px-value">
                {currentEffect.data.cards.map((card, i) => (
                  <PixelIcon key={i} icon={SKILL_CARD_ICONS[card]} size={40} />
                ))}
              </span>
              <p className="px-24">{currentEffect.data.skillName}</p>
              <p className="px-12 px-gold">
                {currentEffect.data.heal > 0
                  ? `恢復 ${currentEffect.data.heal} HP`
                  : `${currentEffect.data.damage} 點傷害`}
              </p>
              {currentEffect.data.lockedSkill && (
                <p>
                  {currentEffect.data.lockedSkill.name}要 Lv{currentEffect.data.lockedSkill.requiredLevel}
                  才會，先用{currentEffect.data.skillName}！
                </p>
              )}
            </>
          ) : (
            <>
              <PixelIcon icon="💨" size={40} />
              <p className="px-24">魔法失控！</p>
            </>
          )}
        </div>
      )}

      {displayState === 'VICTORY' && exam && battleData && (
        <div className="pixel-window px-moment">
          <p className="px-12">{battleData.playerName}</p>
          <p className="px-12 px-gold">通過 {examRank}晉升考核！</p>
          <p>請到公會櫃檯申請晉升。</p>
        </div>
      )}

      {displayState === 'VICTORY' && !exam && (
        <div className="pixel-window px-moment">
          <p className="px-12">{bossName}被打倒了！</p>
          {rewards ? (
            <>
              <p className="px-12 px-gold">+{rewards.gold} 金幣</p>
              {rewards.merit > 0 && <p className="px-12 px-gold">+{rewards.merit} 功績</p>}
              {rewards.item && <p>獲得 {NAMES[rewards.item] ?? rewards.item}</p>}
              {rewards.chest && <p className="px-12">掉了一個寶箱！</p>}
            </>
          ) : (
            <p>{rewarded ? '獎勵發放中，請稍候' : '今天的獎勵領過了，這次沒有獎勵'}</p>
          )}
          {levelUpLines}
        </div>
      )}

      {displayState === 'TRAINED' && training && battleData && (
        <div className="pixel-window px-moment">
          <p className="px-12">{battleData.playerName}</p>
          <p className="px-18">總傷害 {training.totalDamage}</p>
          <p className="px-12">最高一擊 {training.bestHit}</p>
          {rewards ? (
            <p className="px-12 px-gold">
              +{rewards.gold} 金幣 +{rewards.merit} 功績
            </p>
          ) : (
            !training.paid && <p>今天的練功獎勵領完了，還是可以繼續練習！</p>
          )}
          {levelUpLines}
        </div>
      )}

      {displayState === 'CHEST' && chest && <ChestMoment chest={chest} revealed={chestRevealed} />}

      {displayState === 'DEFEAT' && (
        <div className="pixel-window px-moment">
          <p className="px-12">{outOfTurns ? '回合用完了' : `${bossName}還站著`}</p>
          <p>
            {exam
              ? '你很勇敢！可以馬上再挑戰，也可以先買裝備、練習組合技。'
              : inMaze
                ? '你很勇敢！HP 會補滿，可以馬上再挑戰一次。'
                : '你很勇敢！先去治療或換好裝備，再來挑戰一次。'}
          </p>
        </div>
      )}
    </PixelScreen>
  );
}
