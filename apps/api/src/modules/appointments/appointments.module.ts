import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module.js';
import { CarriersModule } from '../carriers/carriers.module.js';
import { YardsModule } from '../yards/yards.module.js';
import { AppointmentsController, GateController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { CarrierAppointmentsController } from './carrier-appointments.controller.js';

@Module({
  imports: [YardsModule, AvailabilityModule, CarriersModule],
  controllers: [AppointmentsController, CarrierAppointmentsController, GateController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
