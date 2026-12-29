import { MazeEvent, MazeMode, MazeSurprise } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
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
import { DIRECTIONS, type Direction, MAZE_MAPS, type MazeMap } from './maze-maps.js';
import { CHOICE_COUNT } from './surprises.js';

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

  @ValidateIf((place: SaveMazePlaceDto) => place.event === 'CHEST' || place.event === 'SURPRISE')
  @IsInt()
  @Min(1)
  @Max(MAX_PAYOUT)
  gold?: number;

  /** What can be drawn at a SURPRISE place; every option has the same chance */
  @ValidateIf((place: SaveMazePlaceDto) => place.event === 'SURPRISE')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(MazeSurprise, { each: true })
  surprises?: MazeSurprise[];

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

  @IsEnum(MazeMode)
  mode!: MazeMode;

  @ValidateIf((maze: SaveMazeDto) => maze.mode === 'SCREEN')
  @IsIn(MAZE_MAPS.map((map) => map.id))
  mapId?: string | null;

  @IsBoolean()
  keepHp!: boolean;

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

export class MoveDto {
  /** Where the phone thinks the adventurer stands, so a resent move counts once */
  @IsInt()
  @Min(0)
  from!: number;

  @IsIn(DIRECTIONS)
  direction!: Direction;
}

export class AnswerSurpriseDto {
  /** The box, hand or element chosen; not for ACTION */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(CHOICE_COUNT - 1)
  choice?: number;

  /** An element card instead of `choice`, for RIDDLE */
  @IsOptional()
  @IsString()
  card?: string;

  /** How many tries the phone has seen, so a resent answer counts once */
  @IsOptional()
  @IsInt()
  @Min(0)
  turn?: number;

  /** Not played, for a long queue or a child who does not want to: gold, no blessing */
  @IsOptional()
  @IsBoolean()
  skip?: boolean;
}

export interface MazePlaceView {
  id: string;
  name: string;
  story: string;
  event: MazeEvent;
  gold: number;
  surprises: MazeSurprise[];
  boss: { id: string; name: string } | null;
}

export interface MazeView {
  id: string;
  name: string;
  story: string;
  enabled: boolean;
  kingLast: boolean;
  rewardsPerDay: number;
  mode: MazeMode;
  mapId: string | null;
  keepHp: boolean;
  places: MazePlaceView[];
}

/**
 * ready: the event can start; done: it is over in this run; locked: the king
 * still waits for other places; completed: the whole maze is done.
 */
export type ArrivalStatus = 'ready' | 'done' | 'locked' | 'completed';

/** What was drawn at a SURPRISE place. The right choice stays out: anyone can open a screen. */
export interface SurpriseView {
  surprise: MazeSurprise;
  /** What to do for ACTION, the question for RIDDLE */
  task: string | null;
  /** What the child chose so far */
  tries: number[];
  /** Set once it is over; `answer` is the slime's hand or the right element, if played */
  result: { gold: number; blessed: boolean; answer: number | null } | null;
}

export interface AnsweredSurprise {
  surprise: SurpriseView;
  /** This was the last thing to do */
  mazeCompleted: boolean;
}

/** Where an adventurer stands in a maze, as the phone at one place shows it. */
export interface ArrivalView {
  status: ArrivalStatus;
  visitId: string | null;
  surprise: SurpriseView | null;
  /** The next enemy starts with less HP */
  blessed: boolean;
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
  /** HP the adventurer starts with; null is full */
  hp: number | null;
  /** The enemy starts with less HP; unset in battles from before surprises */
  blessed?: boolean;
}

/**
 * An adventurer walking a maze on the big screen. Anyone can open a screen, so
 * card values and player ids stay out.
 */
export interface MazeWalk {
  runId: string;
  maze: { name: string; story: string };
  player: { name: string; rank: string; level: number; hp: number; maxHp: number };
  map: MazeMap;
  /** Cells are counted from the top left, row by row */
  position: number;
  trail: number[];
  /** Cells passed by the last move, for the walking animation */
  path: number[];
  places: { name: string; event: MazeEvent; bossId: string | null; cell: number; done: boolean }[];
  /** The place the adventurer stands at, if any */
  here: {
    status: ArrivalStatus;
    visitId: string | null;
    place: MazePlaceView;
    surprise: SurpriseView | null;
  } | null;
  /** The next enemy starts with less HP */
  blessed: boolean;
  paid: boolean;
  /** Collected on this run */
  gold: number;
  completed: boolean;
}
