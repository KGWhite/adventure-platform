import type { OpenedChest } from '../../types/chest.js';
import { itemIcon, itemStatText } from '../../utils/itemIcons.js';
import { SKILL_CARD_ICONS } from '../../utils/skillCards.js';
import { PixelIcon } from '../pixel/PixelIcon.js';

/** The window over an opened chest; the chest itself is drawn into the scenery. */
export function ChestMoment({ chest, revealed }: { chest: OpenedChest; revealed: boolean }) {
  const { content, playerName } = chest;
  if (!revealed) {
    return (
      <div className="pixel-window px-moment">
        <p className="px-12">{playerName} 正在打開寶箱⋯⋯</p>
      </div>
    );
  }
  return (
    <div className="pixel-window px-moment" aria-live="polite">
      <p>{playerName}</p>
      {content.type === 'SKILL' && (
        <>
          <p className="px-gold">學會秘技</p>
          <p className="px-24">{content.skill.name}</p>
          <span className="px-value">
            {content.skill.cards.map((card, i) => (
              <PixelIcon key={i} icon={SKILL_CARD_ICONS[card]} size={24} />
            ))}
          </span>
          <p>連續刷這兩張卡就能使出！</p>
        </>
      )}
      {content.type === 'ITEM' && (
        <>
          <PixelIcon icon={itemIcon(content.item.iconKey, content.item.type)} size={40} />
          <p className="px-18">{content.item.name}</p>
          <p className="px-gold">{itemStatText(content.item)}</p>
          <p>到公會櫃檯就能裝備</p>
        </>
      )}
      {content.type === 'GOLD' && (
        <>
          <PixelIcon icon="🪙" size={40} />
          {content.gold > 0 ? (
            <p className="px-24 px-gold">+{content.gold} 金幣</p>
          ) : (
            <p>今天的獎勵領過了，這次沒有金幣</p>
          )}
        </>
      )}
    </div>
  );
}
