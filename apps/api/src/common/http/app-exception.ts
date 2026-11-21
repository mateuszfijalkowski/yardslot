import { HttpException, HttpStatus } from '@nestjs/common';

/** Kody błędów API (stabilne – front może na nich polegać; komunikat jest dla człowieka). */
export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  REFRESH_TOKEN_REUSED: 'REFRESH_TOKEN_REUSED',
  REFRESH_RACE: 'REFRESH_RACE',
  CSRF_TOKEN_INVALID: 'CSRF_TOKEN_INVALID',
  FORBIDDEN: 'FORBIDDEN',
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
  NOT_FOUND: 'NOT_FOUND',
  LINK_EXPIRED: 'LINK_EXPIRED',
  CONFLICT: 'CONFLICT',
  SLOT_UNAVAILABLE: 'SLOT_UNAVAILABLE',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  BUSINESS_RULE_VIOLATION: 'BUSINESS_RULE_VIOLATION',
  CARRIER_NOT_ELIGIBLE: 'CARRIER_NOT_ELIGIBLE',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

/** Wyjątek domenowy/HTTP w formacie `{ statusCode, code, message, details }`. */
export class AppException extends HttpException {
  constructor(status: HttpStatus, code: ErrorCode, message: string, details?: unknown) {
    const body: ApiErrorBody = { statusCode: status, code, message };
    if (details !== undefined) body.details = details;
    super(body, status);
  }
}

export const notFound = (message = 'Nie znaleziono zasobu.') =>
  new AppException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, message);

export const forbidden = (message = 'Brak uprawnień do tej operacji.') =>
  new AppException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, message);
