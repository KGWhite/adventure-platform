import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Credential, CredentialType } from '@prisma/client';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { newCardToken } from './card-token.js';

export interface CreateCredentialInput {
  adventurerId: string;
  type: CredentialType;
  value: string;
  enabled?: boolean;
}

export interface ResolvedPlayer {
  id: string;
  name: string;
  rank: string;
  level: number;
  hp: number;
  maxHp: number;
  gold: number;
  merit: number;
  credentialValue: string;
  credentialType: string;
}

@Injectable()
export class CredentialsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(adventurerId?: string): Promise<Credential[]> {
    try {
      return await this.prisma.credential.findMany({
        where: adventurerId ? { adventurerId } : undefined,
        orderBy: { createdAt: 'desc' },
      });
    } catch {
      return [];
    }
  }

  async findById(id: string): Promise<Credential> {
    const cred = await this.prisma.credential.findUnique({
      where: { id },
    });
    if (!cred) {
      throw new NotFoundException(`Credential with ID '${id}' not found`);
    }
    return cred;
  }

  async findByValue(value: string): Promise<Credential | null> {
    try {
      return await this.prisma.credential.findUnique({
        where: { value },
      });
    } catch {
      return null;
    }
  }

  async resolvePlayerByCredential(credentialValue: string): Promise<ResolvedPlayer> {
    const cred = await requireDatabase(() =>
      this.prisma.credential.findUnique({
        where: { value: credentialValue.trim() },
        include: { adventurer: { include: { currentRank: true } } },
      }),
    );
    if (!cred) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'CREDENTIAL_NOT_FOUND',
        message: `No adventurer found for credential value '${credentialValue}'`,
      });
    }
    if (!cred.enabled) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'CREDENTIAL_DISABLED',
        message: 'Credential is disabled',
      });
    }

    const adv = cred.adventurer;
    return {
      id: adv.id,
      name: adv.displayName,
      rank: adv.currentRank.name,
      level: adv.level,
      hp: adv.hp,
      maxHp: adv.maxHp,
      gold: adv.gold,
      merit: adv.merit,
      credentialValue: cred.value,
      credentialType: cred.type,
    };
  }

  async setEnabled(id: string, enabled: boolean): Promise<Credential> {
    return requireDatabase(async () => {
      await this.findById(id);
      return this.prisma.credential.update({ where: { id }, data: { enabled } });
    });
  }

  /** Adventurers keep their progress: it belongs to the profile, not the card. */
  async replace(id: string): Promise<Credential> {
    return requireDatabase(async () => {
      const lost = await this.findById(id);
      const [, issued] = await this.prisma.$transaction([
        this.prisma.credential.update({ where: { id }, data: { enabled: false } }),
        this.prisma.credential.create({
          data: { adventurerId: lost.adventurerId, type: lost.type, value: newCardToken() },
        }),
      ]);
      return issued;
    });
  }

  async create(input: CreateCredentialInput): Promise<Credential> {
    const adventurer = await this.prisma.adventurerProfile.findUnique({
      where: { id: input.adventurerId },
    });
    if (!adventurer) {
      throw new NotFoundException(`Adventurer with ID '${input.adventurerId}' does not exist`);
    }

    const existing = await this.prisma.credential.findUnique({
      where: { value: input.value },
    });
    if (existing) {
      throw new ConflictException(`Credential with value '${input.value}' already exists`);
    }

    return this.prisma.credential.create({
      data: {
        adventurerId: input.adventurerId,
        type: input.type,
        value: input.value,
        enabled: input.enabled ?? true,
      },
    });
  }
}
