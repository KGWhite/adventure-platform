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
}

export class UpdateBossRewardDto {
  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardGold!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardMerit!: number;
}
