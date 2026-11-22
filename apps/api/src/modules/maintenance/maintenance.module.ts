import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { MaintenanceService } from './maintenance.service.js';
import { MaintenanceWorker } from './maintenance.worker.js';

/** Zadania cykliczne: no-show, sweeper przypomnień, anonimizacja danych osobowych, ostrzeżenia OCP. */
@Module({
  imports: [AppointmentsModule, NotificationsModule],
  providers: [MaintenanceService, MaintenanceWorker],
  exports: [MaintenanceService],
})
export class MaintenanceModule {}
