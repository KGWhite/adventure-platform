import { Controller, Get, Query } from '@nestjs/common';
import { ScreensGateway } from './screens.gateway.js';

@Controller('events')
export class ScreensController {
  constructor(private readonly screensGateway: ScreensGateway) {}

  @Get('status')
  getStatus(@Query('displayId') displayId?: string) {
    return {
      status: 'ok',
      displayId: displayId || 'all',
      wsClients: this.screensGateway.countScreens(displayId),
      timestamp: new Date().toISOString(),
    };
  }
}
