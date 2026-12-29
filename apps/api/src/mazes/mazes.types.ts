import { MazeEvent } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_PAYOUT } from '../bosses/bosses.types.js';

const MAX_PLACES = 30;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SaveMazePlaceDto {
  /** Set for a place that already exists, so its visits are kept */
  @IsOptional()
  @IsString()
  id?: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(300)
  story!: string;

  @IsEnum(MazeEvent)
  event!: MazeEvent;

  @ValidateIf((place: SaveMazePlaceDto) => place.event === 'CHEST')
  @IsInt()
  @Min(1)
  @Max(MAX_PAYOUT)
  gold?: number;

  @ValidateIf((place: SaveMazePlaceDto) => place.event === 'ENEMY' || place.event === 'KING')
  @IsString()
  @IsNotEmpty()
  bossId?: string;
}

export class SaveMazeDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(300)
  story!: string;

  @IsBoolean()
  enabled!: boolean;

  @IsBoolean()
  kingLast!: boolean;

  @IsInt()
  @Min(0)
  @Max(100)
  rewardsPerDay!: number;

  /** In the order they are shown; places left out are removed */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PLACES)
  @ValidateNested({ each: true })
  @Type(() => SaveMazePlaceDto)
  places!: SaveMazePlaceDto[];
}

export class ArriveDto {
  @IsString()
  @IsNotEmpty()
  credentialValue!: string;

  /** Start again after the maze was completed */
  @IsOptional()
  @IsBoolean()
  startOver?: boolean;
}

export interface MazePlaceView {
  id: string;
  name: string;
  story: string;
  event: MazeEvent;
  gold: number;
  boss: { id: string; name: string } | null;
}

export interface MazeView {
  id: string;
  name: string;
  story: string;
  enabled: boolean;
  kingLast: boolean;
  rewardsPerDay: number;
  places: MazePlaceView[];
}

/**
 * ready: the event can start; done: it is over in this run; locked: the king
 * still waits for other places; completed: the whole maze is done.
 */
export type ArrivalStatus = 'ready' | 'done' | 'locked' | 'completed';

/** Where an adventurer stands in a maze, as the phone at one place shows it. */
export interface ArrivalView {
  status: ArrivalStatus;
  visitId: string | null;
  player: { id: string; name: string; rank: string; level: number };
  maze: { id: string; name: string };
  place: MazePlaceView;
  /** Whether this run pays */
  paid: boolean;
  progress: { placeId: string; name: string; done: boolean }[];
}

export interface OpenedMazeChest {
  /** 0 when the run does not pay */
  gold: number;
  /** This chest was the last thing to do */
  mazeCompleted: boolean;
}

/** What a battle needs to know about the place it is fought at. */
export interface MazeFight {
  visitId: string;
  mazeName: string;
  placeName: string;
  king: boolean;
  paid: boolean;
}
