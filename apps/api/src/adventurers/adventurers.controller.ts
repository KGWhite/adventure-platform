import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { StaffOnly } from '../auth/decorators/staff-only.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  AdventurersService,
  CreateAdventurerInput,
  RegisterAdventurerInput,
} from './adventurers.service.js';

class CreateAdventurerDto implements CreateAdventurerInput {
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @IsString()
  @IsNotEmpty()
  displayName!: string;

  @IsOptional()
  @IsString()
  rankCode?: string;

  @IsOptional()
  @IsString()
  rankId?: string;
}

class RegisterAdventurerDto implements RegisterAdventurerInput {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  displayName!: string;

  @IsOptional()
  @IsString()
  rankId?: string;
}

@Controller('adventurers')
export class AdventurersController {
  constructor(private readonly adventurersService: AdventurersService) {}

  // Reads include card tokens, and a token is all it takes to act as the adventurer
  @Get()
  @StaffOnly()
  async listAdventurers() {
    return this.adventurersService.findAll();
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async createAdventurer(@Body() dto: CreateAdventurerDto) {
    return this.adventurersService.create(dto);
  }

  @Post('register')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  async registerAdventurer(@Body() dto: RegisterAdventurerDto) {
    return this.adventurersService.register(dto);
  }

  @Get(':id')
  @StaffOnly()
  async getAdventurer(@Param('id') id: string) {
    return this.adventurersService.findById(id);
  }

  @Get(':id/credentials')
  @StaffOnly()
  async getAdventurerCredentials(@Param('id') id: string) {
    return this.adventurersService.getCredentials(id);
  }
}
