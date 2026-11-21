import { Module } from '@nestjs/common';
import { CarriersController } from './carriers.controller.js';

@Module({ controllers: [CarriersController] })
export class CarriersModule {}
