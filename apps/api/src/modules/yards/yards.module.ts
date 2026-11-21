import { Module } from '@nestjs/common';
import { AdminYardsController, YardsController } from './yards.controller.js';
import { YardsService } from './yards.service.js';

@Module({
  controllers: [YardsController, AdminYardsController],
  providers: [YardsService],
  exports: [YardsService],
})
export class YardsModule {}
