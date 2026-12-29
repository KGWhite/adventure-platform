import { IsInt, Max, Min } from 'class-validator';

/** Upper bound for a single gold or merit payout, to catch typing mistakes. */
export const MAX_PAYOUT = 100_000;

export interface BossData {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  attackPower: number;
  /** Paid for each victory */
  rewardGold: number;
  rewardMerit: number;
  /** Shown with the reward of a victory */
  trophy: string | null;
  /** Only met in mazes: not offered at the boss station */
  mazeOnly: boolean;
}

export const MAX_BOSS_HP = 10_000;
export const MAX_ATTACK_POWER = 1_000;

export class UpdateBossDto {
  @IsInt()
  @Min(1)
  @Max(MAX_BOSS_HP)
  maxHp!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_ATTACK_POWER)
  attackPower!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardGold!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardMerit!: number;
}
