import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { countSpots, MAZE_MAPS } from './maze-maps.js';
import { MazesService } from './mazes.service.js';
import { SaveMazeDto } from './mazes.types.js';

@Controller('admin/mazes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class MazesAdminController {
  constructor(private readonly mazesService: MazesService) {}

  @Get()
  async list() {
    return this.mazesService.findAll(false);
  }

  @Get('maps')
  listMaps() {
    return MAZE_MAPS.map((map) => ({ ...map, spots: countSpots(map) }));
  }

  @Post()
  async create(@Body() dto: SaveMazeDto) {
    return this.mazesService.create(dto);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: SaveMazeDto) {
    return this.mazesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.mazesService.remove(id);
  }
}
