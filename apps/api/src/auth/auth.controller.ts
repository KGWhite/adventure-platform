import { Body, Controller, Get, HttpCode, HttpStatus, Ip, Post, Put, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthService, ChangePasswordDto, LoginDto } from './auth.service.js';
import { CurrentUser, type RequestUser } from './decorators/current-user.decorator.js';
import { Roles } from './decorators/roles.decorator.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';
import { LoginLimiter } from './login-limiter.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly loginLimiter: LoginLimiter,
  ) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() loginDto: LoginDto, @Ip() address: string) {
    return this.loginLimiter.guard(loginDto.username, address, () =>
      this.authService.login(loginDto),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getMe(@CurrentUser() user: RequestUser) {
    return this.authService.getCurrentUser(user.id);
  }

  /** Staff passwords are reset by an admin instead */
  @Put('password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async changePassword(
    @CurrentUser() user: RequestUser,
    @Body() dto: ChangePasswordDto,
    @Ip() address: string,
  ) {
    return this.loginLimiter.guard(user.username, address, () =>
      this.authService.changePassword(user.id, dto),
    );
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout() {
    return { status: 'ok' };
  }
}
