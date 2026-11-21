import { Module } from '@nestjs/common';
import {
  CarrierVerificationProvider,
  LocalCarrierVerificationProvider,
} from './carrier-verification.js';
import {
  AdminCarriersController,
  CarrierPanelController,
  CarriersController,
} from './carriers.controller.js';
import { CarriersService } from './carriers.service.js';

/** Firmy przewozowe: admin (umowy, OCP), panel przewoźnika (firma, kierowcy, lawety), weryfikacja. */
@Module({
  controllers: [CarriersController, AdminCarriersController, CarrierPanelController],
  providers: [
    CarriersService,
    { provide: CarrierVerificationProvider, useClass: LocalCarrierVerificationProvider },
  ],
  exports: [CarrierVerificationProvider, CarriersService],
})
export class CarriersModule {}
