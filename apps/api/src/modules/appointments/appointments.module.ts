import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module.js';
import { YardsModule } from '../yards/yards.module.js';
import { AppointmentsController, GateController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { ManageAppointmentController } from './manage-appointment.controller.js';
import { ManageTokensService } from './manage-tokens.service.js';
import { PublicAppointmentsController } from './public-appointments.controller.js';

@Module({
  imports: [YardsModule, AvailabilityModule],
  controllers: [
    PublicAppointmentsController,
    ManageAppointmentController,
    AppointmentsController,
    GateController,
  ],
  providers: [AppointmentsService, ManageTokensService],
  exports: [AppointmentsService, ManageTokensService],
})
export class AppointmentsModule {}
