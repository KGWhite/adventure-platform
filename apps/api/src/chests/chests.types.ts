import { IsInt, Max, Min } from 'class-validator';
import type { SecretSkillSummary } from '../battles/skills.js';
import { MAX_PAYOUT } from '../bosses/bosses.types.js';
import type { ItemView } from '../inventory/inventory.types.js';

export interface ChestSettings {
  /** Chance that a boss victory drops a chest; 0 turns boss drops off */
  dropPercent: number;
  /** After this many victories in a row without a chest, the next one drops */
  maxDryWins: number;
  /** What a chest holds; the rest up to 100 is gold */
  skillPercent: number;
  itemPercent: number;
  gold: number;
}

export class UpdateChestSettingsDto implements ChestSettings {
  @IsInt()
  @Min(0)
  @Max(100)
  dropPercent!: number;

  @IsInt()
  @Min(0)
  @Max(99)
  maxDryWins!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  skillPercent!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  itemPercent!: number;

  @IsInt()
  @Min(1)
  @Max(MAX_PAYOUT)
  gold!: number;
}

export type ChestContent =
  | { type: 'SKILL'; skill: SecretSkillSummary }
  | { type: 'ITEM'; item: ItemView }
  | { type: 'GOLD'; gold: number };

export interface OpenedChest {
  chestId: string;
  playerId: string;
  playerName: string;
  content: ChestContent;
}
