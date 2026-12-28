import { useEffect, useState } from 'react';
import type { EquipmentSlot, Inventory, Item } from '../../types/shop.js';
import { SLOT_LABELS } from '../../utils/itemIcons.js';

interface InventoryCardProps {
  apiUrl: string;
  playerId?: string;
}

const SLOTS: EquipmentSlot[] = ['WEAPON', 'ARMOR'];

function itemStats(item: Item) {
  return [item.attack && `攻擊 +${item.attack}`, item.defense && `防禦 +${item.defense}`]
    .filter(Boolean)
    .join(' ');
}

/** Equipment and backpack, read-only: changed at the guild terminal. */
export function InventoryCard({ apiUrl, playerId }: InventoryCardProps) {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!playerId) return;
    fetch(`${apiUrl}/api/v1/players/${playerId}/inventory`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: Inventory) => setInventory(data))
      .catch(() => setFailed(true));
  }, [apiUrl, playerId]);

  const spare = inventory?.items.filter((entry) => !entry.equipped) ?? [];

  return (
    <section className="pixel-window">
      <h2>裝備</h2>
      {!inventory ? (
        <p>{failed || !playerId ? '目前無法載入裝備資料。' : '載入中'}</p>
      ) : (
        <>
          {SLOTS.map((slot) => {
            const entry = inventory.equipment[slot];
            return (
              <p key={slot} className="home-line">
                <span>{entry ? entry.item.name : `還沒有${SLOT_LABELS[slot]}`}</span>
                {entry && <span>{itemStats(entry.item)}</span>}
              </p>
            );
          })}
          <p className="home-line">
            <span>合計</span>
            <span>
              攻擊 {inventory.attack} 防禦 {inventory.defense}
            </span>
          </p>
          <h3>背包</h3>
          <p>{spare.length > 0 ? spare.map((entry) => entry.item.name).join('、') : '沒有其他裝備'}</p>
          <p className="home-soft">換裝備請到公會櫃檯。</p>
        </>
      )}
    </section>
  );
}
