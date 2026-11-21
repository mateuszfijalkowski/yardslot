import { Module } from '@nestjs/common';
import { LiveEventsService } from './live-events.service.js';
import { LiveController } from './live.controller.js';

/** Odświeżanie na żywo: SSE + Redis pub/sub (wiele instancji API). */
@Module({
  controllers: [LiveController],
  providers: [LiveEventsService],
  exports: [LiveEventsService],
})
export class LiveModule {}
