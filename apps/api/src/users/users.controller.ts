import { Body, Controller, Get, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { SafeUser, UsersService } from './users.service.js';

// Role is intentionally not accepted from clients: POST /users always creates
// USER accounts and POST /users/staff always creates STAFF accounts.
export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  username!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class CreateStaffDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  username!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  /** Guild managers may review promotions */
  @IsOptional()
  @IsBoolean()
  isGuildManager?: boolean;
}

export class UpdateStaffDto {
  @IsBoolean()
  isGuildManager!: boolean;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(8)
  password!: string;
}

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async createUser(@Body() dto: CreateUserDto): Promise<SafeUser> {
    return this.usersService.create({
      username: dto.username,
      password: dto.password,
      role: Role.USER,
    });
  }

  @Post('staff')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async createStaff(@Body() dto: CreateStaffDto): Promise<SafeUser> {
    return this.usersService.create({
      username: dto.username,
      password: dto.password,
      role: Role.STAFF,
      isGuildManager: dto.isGuildManager,
    });
  }

  @Patch('staff/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async updateStaff(@Param('id') id: string, @Body() dto: UpdateStaffDto): Promise<SafeUser> {
    return this.usersService.setGuildManager(id, dto.isGuildManager);
  }

  @Put('staff/:id/password')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async resetStaffPassword(
    @Param('id') id: string,
    @Body() dto: ResetPasswordDto,
  ): Promise<SafeUser> {
    return this.usersService.resetStaffPassword(id, dto.password);
  }

  @Get('staff')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async listStaff(): Promise<SafeUser[]> {
    return this.usersService.findStaff();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async getUser(@Param('id') id: string): Promise<SafeUser> {
    return this.usersService.findById(id);
  }
}
