import { IsInt, Max, Min } from 'class-validator';
import { MAX_PAYOUT } from '../bosses/bosses.types.js';

export interface TrainingSettings {
  /** Turns in one run */
  turnLimit: number;
  /** Paid for each run, up to paidRunsPerDay */
  rewardGold: number;
  rewardMerit: number;
  paidRunsPerDay: number;
}

export class UpdateTrainingSettingsDto implements TrainingSettings {
  @IsInt()
  @Min(1)
  @Max(20)
  turnLimit!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardGold!: number;

  @IsInt()
  @Min(0)
  @Max(MAX_PAYOUT)
  rewardMerit!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  paidRunsPerDay!: number;
}
