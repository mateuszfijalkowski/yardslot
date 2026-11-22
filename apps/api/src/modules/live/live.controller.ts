import { Controller, type MessageEvent, Sse } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { interval, map, merge, type Observable, of } from 'rxjs';
import { Roles } from '../auth/decorators.js';
import { type LiveMessage, LiveEventsService } from './live-events.service.js';

/** Co ile sekund heartbeat – proxy i przeglądarki nie zamykają „cichego” połączenia. */
export const HEARTBEAT_MS = 25_000;

function toSse(source: Observable<LiveMessage>): Observable<MessageEvent> {
  return merge(
    // Pierwsza wiadomość – klient wie, że połączenie działa (wskaźnik „na żywo”).
    of<MessageEvent>({ type: 'ready', data: {}, retry: 5_000 }),
    source.pipe(map((m): MessageEvent => ({ type: m.type, data: m.data }))),
    interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ type: 'ping', data: {} }))),
  );
}

/** Server-Sent Events: kanał dostępności dni (każdy zalogowany) i personelu (zmiany awizacji). */
@ApiTags('live')
@Controller()
export class LiveController {
  constructor(private readonly live: LiveEventsService) {}

  @Sse('availability/events')
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'SSE: zmiany dostępności (każdy zalogowany)',
    description:
      'Zdarzenia `availability.changed { yardId, date }` (`date: null` = wszystkie dni), `ready` ' +
      'po połączeniu i `ping` co 25 s. Bez danych osobowych – klient odświeża dane przez REST.',
  })
  @ApiProduces('text/event-stream')
  availabilityEvents(): Observable<MessageEvent> {
    return toSse(this.live.stream('availability'));
  }

  @Sse('staff/events')
  @Roles('DISPATCHER', 'GATE')
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'SSE: zmiany awizacji (personel)',
    description:
      'Zdarzenia `appointment.changed { appointmentId, change, status, dates }`. ' +
      'Uwierzytelnienie ciasteczkiem sesji (jak REST).',
  })
  @ApiProduces('text/event-stream')
  staffEvents(): Observable<MessageEvent> {
    return toSse(this.live.stream('staff'));
  }
}
