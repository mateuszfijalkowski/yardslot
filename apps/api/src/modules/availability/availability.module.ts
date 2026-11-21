import { Module } from '@nestjs/common';
import { YardsModule } from '../yards/yards.module.js';
import { AvailabilityService } from './availability.service.js';
import { PublicAvailabilityController } from './public-availability.controller.js';

@Module({
  imports: [YardsModule],
  controllers: [PublicAvailabilityController],
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
