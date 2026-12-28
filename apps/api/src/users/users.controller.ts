import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';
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
    });
  }

  @Get('staff')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async listStaff(): Promise<SafeUser[]> {
    return this.usersService.findStaff();
  }

  @Get(':id')
  async getUser(@Param('id') id: string): Promise<SafeUser> {
    return this.usersService.findById(id);
  }
}
