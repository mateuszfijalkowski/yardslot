import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module.js';
import { YardsModule } from '../yards/yards.module.js';
import { AppointmentsController, GateController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { PublicAppointmentsController } from './public-appointments.controller.js';

@Module({
  imports: [YardsModule, AvailabilityModule],
  controllers: [PublicAppointmentsController, AppointmentsController, GateController],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}
