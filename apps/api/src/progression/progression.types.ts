import { IsNotEmpty, IsOptional, IsString } from 'class-validator';
import type { SecretSkillSummary } from '../battles/skills.js';
import type { EquipmentView } from '../inventory/inventory.types.js';
import type { PromotionStatus } from '../promotions/promotions.types.js';
import type { SkillSummary, levelProgress } from './levels.js';

export class StatusScanDto {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  @IsOptional()
  @IsString()
  displayId?: string;
}

export interface LevelGuide {
  levels: { level: number; merit: number }[];
  skills: SkillSummary[];
}

export interface StatusSkillView extends SkillSummary {
  unlocked: boolean;
  isNew: boolean;
}

/** A skill only chests hold; its name and cards stay hidden until learned. */
export type SecretSkillView = { learned: false } | ({ learned: true } & SecretSkillSummary);

export interface StatusScanResult {
  player: {
    id: string;
    name: string;
    rank: { code: string; name: string };
    gold: number;
    merit: number;
  };
  level: ReturnType<typeof levelProgress>;
  skills: StatusSkillView[];
  secretSkills: SecretSkillView[];
  equipment: EquipmentView;
  promotion: PromotionStatus | null;
  leveledUpSinceLastSeen: boolean;
}
