import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { User } from '@prisma/client';
import bcryptjs from 'bcryptjs';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service.js';
import { sanitizeUser } from '../users/users.service.js';

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  username!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

// Hash of a random value nobody kept
const UNKNOWN_USER_HASH = '$2b$10$LuDUnOSEc/ocr8/csAT50uISKsDK0w1OrIt1n4wz6nbm6z9cOA7rS';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async validateUser(username: string, pass: string) {
    const user = await this.prisma.user.findUnique({
      where: { username },
    });
    // Compare either way, so the response time does not reveal which names exist
    const isMatch = await bcryptjs.compare(pass, user?.passwordHash ?? UNKNOWN_USER_HASH);
    if (!user || !isMatch) {
      throw new UnauthorizedException('Invalid username or password');
    }

    return user;
  }

  async login(loginDto: LoginDto) {
    const user = await this.validateUser(loginDto.username, loginDto.password);

    return this.createSession(user);
  }

  /** Signs the account out everywhere else and returns a new session for the caller. */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    // Not 401: the caller's own session is still valid
    if (!(await bcryptjs.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'WRONG_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await bcryptjs.hash(dto.newPassword, 10),
        tokenVersion: { increment: 1 },
      },
    });
    return this.createSession(updated);
  }

  private createSession(user: User) {
    const accessToken = this.jwtService.sign({
      sub: user.id,
      username: user.username,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    return {
      accessToken,
      user: sanitizeUser(user),
    };
  }

  async getCurrentUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        adventurerProfile: {
          include: {
            currentRank: true,
            credentials: true,
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return sanitizeUser(user);
  }
}
