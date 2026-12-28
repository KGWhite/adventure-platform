import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CredentialType, Role } from '@prisma/client';
import bcryptjs from 'bcryptjs';
import { newCardToken } from '../credentials/card-token.js';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateAdventurerInput {
  userId: string;
  displayName: string;
  rankCode?: string;
  rankId?: string;
}

export interface RegisterAdventurerInput {
  displayName: string;
  rankId?: string;
}

const safeUserSelect = {
  id: true,
  username: true,
  role: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class AdventurersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.adventurerProfile.findMany({
      include: {
        currentRank: true,
        user: { select: safeUserSelect },
        credentials: true,
      },
    });
  }

  async findById(id: string) {
    const adventurer = await this.prisma.adventurerProfile.findUnique({
      where: { id },
      include: {
        currentRank: true,
        user: { select: safeUserSelect },
        credentials: true,
      },
    });

    if (!adventurer) {
      throw new NotFoundException(`Adventurer with ID '${id}' not found`);
    }

    return adventurer;
  }

  async findByUserId(userId: string) {
    const adventurer = await this.prisma.adventurerProfile.findUnique({
      where: { userId },
      include: {
        currentRank: true,
        user: { select: safeUserSelect },
        credentials: true,
      },
    });

    if (!adventurer) {
      throw new NotFoundException(`Adventurer for user ID '${userId}' not found`);
    }

    return adventurer;
  }

  async create(input: CreateAdventurerInput) {
    // 1. Check if user exists
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
    });
    if (!user) {
      throw new NotFoundException(`User with ID '${input.userId}' does not exist`);
    }

    // 2. Check if user already has an adventurer profile
    const existing = await this.prisma.adventurerProfile.findUnique({
      where: { userId: input.userId },
    });
    if (existing) {
      throw new ConflictException(`User already has an adventurer profile`);
    }

    // 3. Resolve rank (default to Rank F if not specified)
    const rankId = input.rankId ?? (await this.findRankId({ code: input.rankCode || 'F' }));

    return this.prisma.adventurerProfile.create({
      data: {
        userId: input.userId,
        displayName: input.displayName,
        currentRankId: rankId,
      },
      include: {
        currentRank: true,
        user: { select: safeUserSelect },
        credentials: true,
      },
    });
  }

  /** Creates the account, the profile and the first card in one step. */
  async register(input: RegisterAdventurerInput) {
    return requireDatabase(async () => {
      const rankId = await this.findRankId(input.rankId ? { id: input.rankId } : { code: 'F' });
      // Adventurers identify themselves with the card. The account exists because
      // a profile needs one; nobody knows its password, so it cannot log in.
      const passwordHash = await bcryptjs.hash(randomBytes(24).toString('base64url'), 10);

      return this.prisma.adventurerProfile.create({
        data: {
          displayName: input.displayName,
          currentRank: { connect: { id: rankId } },
          user: {
            create: {
              username: `adv-${randomBytes(6).toString('hex')}`,
              passwordHash,
              role: Role.USER,
            },
          },
          // One token per card: the printed QR code and the NFC chip carry the same link
          credentials: {
            create: { type: CredentialType.QRCODE, value: newCardToken() },
          },
        },
        include: {
          currentRank: true,
          user: { select: safeUserSelect },
          credentials: true,
        },
      });
    });
  }

  private async findRankId(where: { id: string } | { code: string }): Promise<string> {
    const rank = await this.prisma.rank.findUnique({ where });
    if (!rank) {
      const label = 'id' in where ? `ID '${where.id}'` : `code '${where.code}'`;
      throw new BadRequestException(`Rank with ${label} not found`);
    }
    return rank.id;
  }

  async getCredentials(adventurerId: string) {
    // Verify adventurer exists
    await this.findById(adventurerId);

    return this.prisma.credential.findMany({
      where: { adventurerId },
      orderBy: { createdAt: 'desc' },
    });
  }
}
