import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { type ApiErrorBody, ErrorCode } from './app-exception.js';

/** Kod i polski komunikat domyślny dla statusów bez własnego kodu (np. 404 z routera Nest). */
const DEFAULTS: Partial<Record<number, { code: ErrorCode; message: string }>> = {
  400: { code: ErrorCode.VALIDATION_FAILED, message: 'Niepoprawne żądanie.' },
  401: { code: ErrorCode.UNAUTHENTICATED, message: 'Wymagane zalogowanie.' },
  403: { code: ErrorCode.FORBIDDEN, message: 'Brak uprawnień do tej operacji.' },
  404: { code: ErrorCode.NOT_FOUND, message: 'Nie znaleziono zasobu.' },
  409: { code: ErrorCode.CONFLICT, message: 'Konflikt z aktualnym stanem danych.' },
  413: { code: ErrorCode.PAYLOAD_TOO_LARGE, message: 'Przesłane dane są za duże.' },
  429: {
    code: ErrorCode.TOO_MANY_REQUESTS,
    message: 'Zbyt wiele żądań. Spróbuj ponownie za chwilę.',
  },
};

/**
 * Jeden format błędów w całym API: `{ statusCode, code, message, details? }`.
 * Błędy nieznane → 500 bez szczegółów technicznych w odpowiedzi (szczegóły tylko w logu).
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    if (body.statusCode >= 500) {
      this.logger.error(
        exception instanceof Error ? (exception.stack ?? exception.message) : exception,
      );
    }
    response.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown): ApiErrorBody {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      if (typeof raw === 'object' && raw !== null && 'code' in raw && 'message' in raw) {
        return { ...(raw as ApiErrorBody), statusCode: status };
      }
      const fallback = DEFAULTS[status] ?? {
        code: status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.CONFLICT,
        message: status >= 500 ? 'Wystąpił nieoczekiwany błąd serwera.' : 'Żądanie odrzucone.',
      };
      return { statusCode: status, ...fallback };
    }
    // Błąd parsera body (np. za duże lub niepoprawny JSON) przychodzi z Express jako zwykły Error.
    const status = (exception as { status?: number; type?: string }).status;
    if (status === HttpStatus.PAYLOAD_TOO_LARGE || status === HttpStatus.BAD_REQUEST) {
      return { statusCode: status, ...DEFAULTS[status]! };
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Wystąpił nieoczekiwany błąd serwera.',
    };
  }
}
