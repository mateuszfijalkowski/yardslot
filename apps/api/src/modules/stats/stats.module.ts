import { Module } from '@nestjs/common';
import { YardsModule } from '../yards/yards.module.js';
import { StatsCache } from './stats-cache.js';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';

/** Panel statystyk: agregacje SQL + krótki cache w Redisie. */
@Module({
  imports: [YardsModule],
  controllers: [StatsController],
  providers: [StatsService, StatsCache],
})
export class StatsModule {}
