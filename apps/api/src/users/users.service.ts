import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, User } from '@prisma/client';
import bcryptjs from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';

export type SafeUser = Omit<User, 'passwordHash' | 'tokenVersion'>;

export function sanitizeUser<T extends { passwordHash?: string; tokenVersion?: number }>(
  user: T,
): Omit<T, 'passwordHash' | 'tokenVersion'> {
  const { passwordHash, tokenVersion, ...safe } = user;
  return safe;
}

export interface CreateUserInput {
  username: string;
  password: string;
  role?: Role;
  isGuildManager?: boolean;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateUserInput): Promise<SafeUser> {
    const existing = await this.prisma.user.findUnique({
      where: { username: input.username },
    });
    if (existing) {
      throw new ConflictException(`Username '${input.username}' already exists`);
    }

    const passwordHash = await bcryptjs.hash(input.password, 10);
    const user = await this.prisma.user.create({
      data: {
        username: input.username,
        passwordHash,
        role: input.role ?? Role.USER,
        isGuildManager: input.isGuildManager ?? false,
      },
    });

    return sanitizeUser(user);
  }

  async findStaff(): Promise<SafeUser[]> {
    const users = await this.prisma.user.findMany({
      where: { role: Role.STAFF },
      orderBy: { createdAt: 'asc' },
    });
    return users.map((user) => sanitizeUser(user));
  }

  async setGuildManager(id: string, isGuildManager: boolean): Promise<SafeUser> {
    const updated = await this.prisma.user.updateMany({
      where: { id, role: Role.STAFF },
      data: { isGuildManager },
    });
    if (updated.count === 0) {
      throw new NotFoundException(`Staff account '${id}' not found`);
    }
    return this.findById(id);
  }

  /** Sets a new password and signs the account out on every device. */
  async resetStaffPassword(id: string, password: string): Promise<SafeUser> {
    const updated = await this.prisma.user.updateMany({
      where: { id, role: Role.STAFF },
      data: {
        passwordHash: await bcryptjs.hash(password, 10),
        tokenVersion: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new NotFoundException(`Staff account '${id}' not found`);
    }
    return this.findById(id);
  }

  async findById(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });
    if (!user) {
      throw new NotFoundException(`User with ID '${id}' not found`);
    }
    return sanitizeUser(user);
  }

  async findByUsername(username: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { username },
    });
    if (!user) {
      throw new NotFoundException(`User with username '${username}' not found`);
    }
    return sanitizeUser(user);
  }

  async findWithPassword(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { username },
    });
  }
}
