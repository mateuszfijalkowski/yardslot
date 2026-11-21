import { Injectable } from '@nestjs/common';
import { type CarrierEligibility, CarrierProblem, CarrierWarning } from '@yardslot/shared';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { notFound } from '../../common/http/app-exception.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Ostrzeżenie o wygasającej umowie / OCP – w ciągu tylu dni. */
export const EXPIRY_WARNING_DAYS = 14;

/** Data z kolumny `@db.Date` (północ UTC) jako `YYYY-MM-DD`. */
export const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

interface CompanyRules {
  status: string;
  contractValidUntil: Date;
  ocpValidUntil: Date;
}

/**
 * Reguły przewoźnika z kontem, czysta funkcja: firma aktywna, umowa i OCP ważne
 * **w dniu awizacji** → rezerwacja możliwa (i automatycznie potwierdzona). Wygasające w ciągu
 * 14 dni → ostrzeżenie. `today` i `onDate` to dni kalendarzowe w strefie placu.
 */
export function evaluateEligibility(
  company: CompanyRules,
  today: string,
  onDate: string = today,
): CarrierEligibility {
  const contract = dateOnly(company.contractValidUntil);
  const ocp = dateOnly(company.ocpValidUntil);
  const contractDaysLeft = differenceInCalendarDays(parseISO(contract), parseISO(today));
  const ocpDaysLeft = differenceInCalendarDays(parseISO(ocp), parseISO(today));

  const problems: CarrierProblem[] = [];
  if (company.status !== 'ACTIVE') problems.push(CarrierProblem.SUSPENDED);
  if (contract < onDate) problems.push(CarrierProblem.CONTRACT_EXPIRED);
  if (ocp < onDate) problems.push(CarrierProblem.OCP_EXPIRED);

  const warnings: CarrierWarning[] = [];
  if (ocpDaysLeft >= 0 && ocpDaysLeft <= EXPIRY_WARNING_DAYS) {
    warnings.push(CarrierWarning.OCP_EXPIRING);
  }
  if (contractDaysLeft >= 0 && contractDaysLeft <= EXPIRY_WARNING_DAYS) {
    warnings.push(CarrierWarning.CONTRACT_EXPIRING);
  }
  return { canBook: problems.length === 0, problems, warnings, ocpDaysLeft, contractDaysLeft };
}

/** Komunikaty blokady (po polsku – trafiają do przewoźnika w odpowiedzi API). */
export const CARRIER_PROBLEM_MESSAGES: Record<CarrierProblem, string> = {
  SUSPENDED: 'Konto firmy jest zawieszone – skontaktuj się z administratorem placu.',
  CONTRACT_EXPIRED: 'Umowa z placem nie obejmuje tego terminu (wygasła lub wygaśnie wcześniej).',
  OCP_EXPIRED:
    'Polisa OCP przewoźnika nie obejmuje tego terminu – prześlij administratorowi aktualną polisę.',
};

/**
 * Punkt rozszerzenia: weryfikacja przewoźnika przed rezerwacją.
 * Domyślnie dane z bazy (wprowadzone przez admina); integracja z zewnętrznym rejestrem
 * (np. weryfikacja polisy u ubezpieczyciela) to nowa implementacja tego interfejsu.
 */
export abstract class CarrierVerificationProvider {
  abstract verify(
    companyId: string,
    today: string,
    onDate: string,
  ): Promise<CarrierEligibility & { companyName: string }>;
}

@Injectable()
export class LocalCarrierVerificationProvider extends CarrierVerificationProvider {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async verify(companyId: string, today: string, onDate: string) {
    const company = await this.prisma.carrierCompany.findUnique({ where: { id: companyId } });
    if (!company) throw notFound('Nie znaleziono firmy przewozowej.');
    return { ...evaluateEligibility(company, today, onDate), companyName: company.name };
  }
}
