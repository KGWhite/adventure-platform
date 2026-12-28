import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { requireDatabase } from '../prisma/database-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { getJwtSecret } from './jwt-secret.js';

export interface JwtPayload {
  sub: string;
  username: string;
  role: string;
  /** Missing in tokens issued before versions existed, which count as 0 */
  tokenVersion?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await requireDatabase(() =>
      this.prisma.user.findUnique({ where: { id: payload.sub } }),
    );
    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }
    if ((payload.tokenVersion ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException('Password was changed, please log in again');
    }
    return {
      id: user.id,
      username: user.username,
      role: user.role,
      isGuildManager: user.isGuildManager,
    };
  }
}
