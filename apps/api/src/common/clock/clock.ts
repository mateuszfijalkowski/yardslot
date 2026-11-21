import { Global, Injectable, Module } from '@nestjs/common';

/**
 * Źródło „teraz” dla logiki domenowej. Wstrzykiwane zamiast `new Date()`, żeby testy
 * (np. no-show, wyprzedzenie, horyzont) mogły podstawić stały moment.
 */
@Injectable()
export class ClockService {
  now(): Date {
    return new Date();
  }
}

@Global()
@Module({ providers: [ClockService], exports: [ClockService] })
export class ClockModule {}
