import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Blokada doradcza PostgreSQL na (plac, dzień lokalny).
 *
 * `pg_advisory_xact_lock` trzyma blokadę do końca transakcji. Dwie rezerwacje tego samego dnia
 * wykonują „sprawdź dostępność → zapisz” po kolei, więc nie da się przekroczyć limitu lawet.
 * Rezerwacje różnych dni nie czekają na siebie. Przy przełożeniu na inny dzień blokujemy oba dni
 * zawsze w tej samej (posortowanej) kolejności – bez ryzyka zakleszczenia.
 *
 * Klucz: 64-bitowy hash tekstu `yardId:YYYY-MM-DD` (`hashtextextended`).
 */
export async function lockYardDays(
  tx: Prisma.TransactionClient,
  yardId: string,
  localDates: readonly string[],
): Promise<void> {
  for (const date of [...new Set(localDates)].sort()) {
    const key = `${yardId}:${date}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}::text, 0))`;
  }
}

/** Kolejny numer awizacji w roku – licznik w bazie, inkrementowany atomowo (UPSERT … RETURNING). */
export async function nextReferenceSequence(
  tx: Prisma.TransactionClient,
  year: number,
): Promise<number> {
  const rows = await tx.$queryRaw<{ lastValue: number }[]>`
    INSERT INTO "ReferenceCounter" ("year", "lastValue") VALUES (${year}, 1)
    ON CONFLICT ("year") DO UPDATE SET "lastValue" = "ReferenceCounter"."lastValue" + 1
    RETURNING "lastValue"`;
  return rows[0]!.lastValue;
}

/** Ustawienia transakcji rezerwacji: przy wielu równoległych żądaniach czekają w kolejce na blokadę. */
export const BOOKING_TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;
