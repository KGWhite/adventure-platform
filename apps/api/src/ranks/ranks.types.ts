import { IsBoolean, IsInt, Max, Min } from 'class-validator';

export class UpdateRankExamDto {
  @IsBoolean()
  examRequired!: boolean;

  @IsInt()
  @Min(1)
  @Max(9999)
  examHp!: number;

  @IsInt()
  @Min(1)
  @Max(99)
  examTurnLimit!: number;
}
