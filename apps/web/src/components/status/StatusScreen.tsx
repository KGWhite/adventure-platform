import type { ReactNode } from 'react';
import type { LevelGuide, StatusScanResponse, StatusSkill } from '../../types/progression.js';
import { itemIcon } from '../../utils/itemIcons.js';
import { promotionStep } from '../../utils/promotionStep.js';
import { rankLabel } from '../../utils/rankLabel.js';
import { SKILL_CARD_ICONS } from '../../utils/skillCards.js';
import { drawHero } from '../pixel/art.js';
import { PixelBar } from '../pixel/PixelBar.js';
import { PixelIcon } from '../pixel/PixelIcon.js';
import { PixelScreen } from '../pixel/PixelScreen.js';
import type { StatusPhase } from './statusPresenter.js';
import './StatusScreen.css';

function SkillCard({ skill }: { skill: StatusSkill }) {
  if (!skill.unlocked) {
    return (
      <li className="status-skill pixel-window locked">
        <PixelIcon icon="🔒" size={20} />
        <span>Lv{skill.requiredLevel} 學會</span>
      </li>
    );
  }
  return (
    <li className={`status-skill pixel-window ${skill.isNew ? 'is-new' : ''}`}>
      <span className="px-value">
        {skill.cards.map((card, i) => (
          <PixelIcon key={i} icon={SKILL_CARD_ICONS[card]} size={20} />
        ))}
      </span>
      <span>{skill.name}</span>
      {skill.isNew && <span className="px-6 px-gold">新技能</span>}
    </li>
  );
}

interface StatusScreenProps {
  phase: StatusPhase;
  status: StatusScanResponse | null;
  // Level ladder shown while idle, so adventurers see what each level unlocks
  guide?: LevelGuide | null;
  connected?: boolean;
  notice?: string | null;
  /** The kiosk's scanner buttons, on the ground instead of the hint. */
  controls?: ReactNode;
}

export function StatusScreen({
  phase,
  status,
  guide = null,
  connected,
  notice = null,
  controls,
}: StatusScreenProps) {
  const level = status?.level;
  const newSkills = status?.skills.filter((skill) => skill.isNew) ?? [];

  const promotion = status?.promotion;
  const step = promotion && promotionStep(promotion, status.player.merit);

  const hint =
    phase === 'idle' ? (
      '看看你現在幾級、學會了哪些技能。'
    ) : phase === 'status' && newSkills.length > 0 ? (
      <span className="px-gold">請到公會領取新的技能卡！</span>
    ) : null;

  return (
    <PixelScreen
      title={phase === 'levelup' ? '升級了！' : phase === 'status' ? '冒險者狀態' : '刷你的冒險者卡！'}
      hint={controls ?? hint}
      connected={connected}
      draw={(g, { width, ground }) => {
        if (phase !== 'levelup' || !status) return;
        drawHero(g, Math.max(40, Math.round(width / 2) - 180), ground, status.player.rank.code, 0, 4);
      }}
    >
      {notice && (
        <p className="pixel-window status-notice" role="alert">
          {notice}
        </p>
      )}

      {phase === 'idle' && guide && (
        <ol className="status-ladder">
          {guide.levels.map((step) => (
            <li key={step.level} className="pixel-window">
              <div className="px-row apart">
                <span className="px-12 px-gold">Lv{step.level}</span>
                <span>{step.merit} 功績</span>
              </div>
              {guide.skills
                .filter((skill) => skill.requiredLevel === step.level)
                .map((skill) => (
                  <div key={skill.id} className="px-row">
                    <span className="px-value">
                      {skill.cards.map((card, i) => (
                        <PixelIcon key={i} icon={SKILL_CARD_ICONS[card]} size={12} />
                      ))}
                    </span>
                    {skill.name}
                  </div>
                ))}
            </li>
          ))}
        </ol>
      )}

      {phase === 'levelup' && status && (
        <div className="pixel-window px-moment">
          <p>{status.player.name}</p>
          <p className="px-24 px-gold">Lv{status.level.current}</p>
          {newSkills.map((skill) => (
            <p key={skill.id}>學會了 {skill.name}！</p>
          ))}
        </div>
      )}

      {phase === 'status' && status && level && (
        <div className="status-columns px-columns">
          <section className="pixel-window px-stack">
            <div className="px-row apart">
              <span className="px-12">{status.player.name}</span>
              <span className="px-gold">{rankLabel(status.player.rank.name)}</span>
            </div>
            <p className="px-24 px-gold">Lv{level.current}</p>
            <div>
              <PixelBar
                value={level.merit - level.currentLevelMerit}
                max={level.nextLevelMerit === null ? 0 : level.nextLevelMerit - level.currentLevelMerit}
              />
              <p>
                {level.meritToNext === null
                  ? '已經是最高等級！'
                  : `再 ${level.meritToNext} 功績升到 Lv${level.current + 1}`}
              </p>
            </div>
            <div className="px-row px-gold">
              <span className="px-value">
                <PixelIcon icon="🪙" size={10} /> {status.player.gold} 金幣
              </span>
              <span className="px-value">
                <PixelIcon icon="🎖️" size={10} /> {status.player.merit} 功績
              </span>
            </div>
            {promotion?.nextRank && step === 'TAKE_EXAM' && (
              <p className="px-gold">可以到 Boss 站挑戰 {rankLabel(promotion.nextRank.name)}晉升考核了！</p>
            )}
            {promotion?.nextRank && step === 'APPLY' && (
              <p className="px-gold">可以到公會申請升 {rankLabel(promotion.nextRank.name)}了！</p>
            )}
            {(['WEAPON', 'ARMOR'] as const).map((slot) => {
              const entry = status.equipment[slot];
              return entry ? (
                <div key={slot} className="px-row">
                  <PixelIcon icon={itemIcon(entry.item.iconKey, slot)} size={16} />
                  {entry.item.name}
                </div>
              ) : (
                <p key={slot} className="px-soft">
                  還沒有{slot === 'WEAPON' ? '武器' : '防具'}
                </p>
              );
            })}
          </section>

          <ul className="status-skills" aria-label="我的技能卡">
            {status.skills.map((skill) => (
              <SkillCard key={skill.id} skill={skill} />
            ))}
            {status.secretSkills.map((skill, i) =>
              skill.learned ? (
                <li key={skill.id} className="status-skill pixel-window">
                  <span className="px-value">
                    {skill.cards.map((card, k) => (
                      <PixelIcon key={k} icon={SKILL_CARD_ICONS[card]} size={20} />
                    ))}
                  </span>
                  <span>{skill.name}</span>
                  <span className="px-6 px-gold">秘技</span>
                </li>
              ) : (
                <li key={`secret-${i}`} className="status-skill pixel-window locked">
                  <PixelIcon icon="🎁" size={20} />
                  <span>寶箱秘技</span>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
    </PixelScreen>
  );
}
